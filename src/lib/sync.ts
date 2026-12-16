"use client";

import { db, type Review } from "./db";

export interface GradeEvent {
  clientId: string;
  word: string;
  quality: number;
  mode: string;
  isNew: boolean;
  ts: number;
}

let flushing = false;

/** 推送 outbox 中的打分明细与记忆状态；失败保留待下次重试 */
export async function flushOutbox() {
  if (flushing) return;
  if (typeof navigator !== "undefined" && !navigator.onLine) return;
  flushing = true;
  try {
    const items = await db.outbox.limit(500).toArray();
    if (!items.length) return;
    const res = await fetch("/api/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        events: items.map((i) => i.event),
        reviews: items.map((i) => i.review),
      }),
    });
    if (res.ok) {
      await db.outbox.bulkDelete(items.map((i) => i.id!));
    }
  } catch {
    // 离线或服务器不可达：保留 outbox
  } finally {
    flushing = false;
  }
}

export async function enqueueGrade(event: GradeEvent, review: Review) {
  await db.outbox.add({ event, review });
  void flushOutbox();
}

/** 拉取服务端记忆状态，按 last 时间戳合并（新者胜） */
export async function pullAndMerge() {
  const res = await fetch("/api/sync");
  if (!res.ok) return;
  const { reviews } = (await res.json()) as { reviews: Review[] };
  await db.transaction("rw", db.reviews, async () => {
    for (const r of reviews) {
      const local = await db.reviews.get(r.word);
      if (!local || r.last > local.last) await db.reviews.put(r);
    }
  });
}

/** 登录后引导：首次上传本地进度 → 拉取合并 → 补传 outbox */
export async function syncBootstrap(userId: string) {
  try {
    const flagKey = `migrated:${userId}`;
    const migrated = await db.kv.get(flagKey);
    if (!migrated) {
      const locals = await db.reviews.toArray();
      if (locals.length) {
        const res = await fetch("/api/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ events: [], reviews: locals }),
        });
        if (!res.ok) return;
      }
      await db.kv.put({ key: flagKey, value: true });
    }
    await pullAndMerge();
    await flushOutbox();
  } catch {
    // 下次会话再试
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => void flushOutbox());
}
