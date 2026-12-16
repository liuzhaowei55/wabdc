"use client";

import { db, todayKey, type DayLog, type Review } from "./db";
import { isNewer } from "./srs";

export interface GradeEvent {
  clientId: string;
  word: string;
  quality: number;
  mode: string;
  isNew: boolean;
  ts: number;
}

let flushing = false;
let backoffMs = 0;
let nextRetryAt = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleRetry() {
  backoffMs = backoffMs ? Math.min(backoffMs * 2, 60000) : 5000;
  nextRetryAt = Date.now() + backoffMs;
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = setTimeout(() => void flushOutbox(), backoffMs);
}

/** 推送 outbox（events + reviews + days），500 一批循环排空；失败指数退避 */
export async function flushOutbox() {
  if (flushing) return;
  if (typeof navigator !== "undefined" && !navigator.onLine) return;
  if (Date.now() < nextRetryAt) return;
  flushing = true;
  try {
    for (;;) {
      const items = await db.outbox.limit(500).toArray();
      if (!items.length) break;
      const res = await fetch("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          events: items.map((i) => i.event),
          reviews: items.map((i) => i.review),
          days: items.map((i) => i.day),
        }),
      });
      if (!res.ok) {
        if (res.status === 401) return; // 未登录：游客模式，保留队列
        scheduleRetry();
        return;
      }
      await db.outbox.bulkDelete(items.map((i) => i.id!));
      await db.kv.put({ key: "lastSyncAt", value: Date.now() });
    }
    backoffMs = 0;
    nextRetryAt = 0;
  } catch {
    scheduleRetry();
  } finally {
    flushing = false;
  }
}

export async function enqueueGrade(event: GradeEvent, review: Review, day: DayLog) {
  await db.outbox.add({ event, review, day });
  void flushOutbox();
}

/** 拉取服务端副本，按统一 LWW 规则合并进本地真值；当日 events 补进今日已背列表 */
export async function pullAndMerge() {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const res = await fetch(`/api/sync?since=${startOfDay.getTime()}`);
  if (!res.ok) return;
  const { reviews, days, events } = (await res.json()) as {
    reviews: Review[];
    days: DayLog[];
    events?: {
      clientId: string;
      word: string;
      quality: number;
      mode: string;
      isNew: number;
      ts: number;
    }[];
  };
  await db.transaction("rw", db.reviews, db.dayLogs, db.studyLog, async () => {
    for (const r of reviews) {
      const local = await db.reviews.get(r.word);
      if (!local || isNewer(r, local)) await db.reviews.put(r);
    }
    for (const d of days ?? []) {
      const local = await db.dayLogs.get([d.date, d.device]);
      if (!local || d.reviewed > local.reviewed || d.learned > local.learned) {
        await db.dayLogs.put({
          date: d.date,
          device: d.device,
          reviewed: Math.max(d.reviewed, local?.reviewed ?? 0),
          learned: Math.max(d.learned, local?.learned ?? 0),
        });
      }
    }
    for (const e of events ?? []) {
      await db.studyLog.put({
        clientId: e.clientId,
        date: todayKey(new Date(e.ts)),
        word: e.word,
        ts: e.ts,
        mode: e.mode,
        quality: e.quality,
        isNew: !!e.isNew,
      });
    }
  });
  await db.kv.put({ key: "lastSyncAt", value: Date.now() });
}

/** 清空本机学习数据（切换账号时用） */
export async function clearLocalStudyData() {
  await db.transaction("rw", db.reviews, db.dayLogs, db.outbox, db.studyLog, async () => {
    await db.reviews.clear();
    await db.dayLogs.clear();
    await db.outbox.clear();
    await db.studyLog.clear();
  });
}

/**
 * 登录后引导。
 * 返回 "switched" 表示检测到账号切换，需 UI 确认后清本地再拉取；
 * 否则完成：首登上传本地 → 拉取合并 → 排空 outbox。
 */
export async function syncBootstrap(userId: string): Promise<"ok" | "switched"> {
  const lastUser = await db.kv.get("lastUserId");
  if (lastUser?.value && lastUser.value !== userId) return "switched";
  try {
    const flagKey = `migrated:${userId}`;
    const migrated = await db.kv.get(flagKey);
    if (!migrated) {
      const locals = await db.reviews.toArray();
      const localDays = await db.dayLogs.toArray();
      if (locals.length || localDays.length) {
        const res = await fetch("/api/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ events: [], reviews: locals, days: localDays }),
        });
        if (!res.ok) return "ok";
      }
      await db.kv.put({ key: flagKey, value: true });
    }
    await db.kv.put({ key: "lastUserId", value: userId });
    await pullAndMerge();
    await flushOutbox();
  } catch {
    // 离线：下次再试
  }
  return "ok";
}

/** 账号切换确认后：清本地 → 记录新账号 → 拉取云端 */
export async function confirmAccountSwitch(userId: string) {
  await clearLocalStudyData();
  await db.kv.put({ key: "lastUserId", value: userId });
  await pullAndMerge();
  await flushOutbox();
}

/** 一轮完整同步：先推本地 outbox，再拉服务端合并（已打开页面靠周期触发收敛它端进度） */
export async function syncNow() {
  await flushOutbox();
  try {
    await pullAndMerge();
  } catch {
    // 离线等：下一周期再试
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => {
    backoffMs = 0;
    nextRetryAt = 0;
    void syncNow();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void syncNow();
  });
  setInterval(() => void syncNow(), 60000);
}
