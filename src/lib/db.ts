import { Dexie, type Table } from "dexie";
import { getDeviceId } from "./device";

export interface Review {
  word: string; // 主键
  ease: number;
  interval: number; // 天
  due: number; // 时间戳
  reps: number;
  lapses: number;
  last: number; // LWW 时间戳
  device: string; // LWW tie-break
}

export interface DayLog {
  date: string; // YYYY-MM-DD
  device: string; // 按设备计数，跨设备求和
  reviewed: number;
  learned: number;
}

export interface Kv {
  key: string;
  value: unknown;
}

export interface OutboxItem {
  id?: number;
  event: {
    clientId: string;
    word: string;
    quality: number;
    mode: string;
    isNew: boolean;
    ts: number;
  };
  review: Review;
  day: DayLog;
}

export interface AudioBlob {
  url: string; // 主键：牛津原始直链
  blob: Blob;
  ts: number; // LRU 最近使用
}

class VocabDB extends Dexie {
  reviews!: Table<Review, string>;
  days!: Table<DayLog, [string, string]>;
  kv!: Table<Kv, string>;
  outbox!: Table<OutboxItem, number>;
  audio!: Table<AudioBlob, string>;

  constructor() {
    super("oxford-vocab");
    this.version(1).stores({
      reviews: "&word, due",
      days: "&date",
      kv: "&key",
    });
    this.version(2).stores({
      reviews: "&word, due",
      days: "&date",
      kv: "&key",
      outbox: "++id",
    });
    // local-first：days 改为 (date, device) 复合主键；review 增加 device
    this.version(3)
      .stores({
        reviews: "&word, due",
        days: "&[date+device], date",
        kv: "&key",
        outbox: "++id",
      })
      .upgrade(async (tx) => {
        const device = getDeviceId();
        await tx
          .table("days")
          .toCollection()
          .modify((d) => {
            d.device = device;
          });
        await tx
          .table("reviews")
          .toCollection()
          .modify((r) => {
            r.device = r.device ?? device;
          });
      });
    // 发音本地缓存：IndexedDB 存 Blob（HTTP LAN 非安全上下文下 Cache API 不可用）
    this.version(4).stores({
      reviews: "&word, due",
      days: "&[date+device], date",
      kv: "&key",
      outbox: "++id",
      audio: "&url, ts",
    });
  }
}

export const db = new VocabDB();

export function todayKey(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export async function getDailyNew(): Promise<number> {
  const row = await db.kv.get("dailyNew");
  return typeof row?.value === "number" ? row.value : 20;
}

export async function setDailyNew(n: number) {
  await db.kv.put({ key: "dailyNew", value: n });
}

/** 今日本设备计数行 */
export async function getTodayLog(): Promise<DayLog> {
  const device = getDeviceId();
  const date = todayKey();
  return (await db.days.get([date, device])) ?? { date, device, reviewed: 0, learned: 0 };
}

/** 按日期聚合（跨设备求和） */
export function aggregateDays(days: DayLog[]): Map<string, { reviewed: number; learned: number }> {
  const map = new Map<string, { reviewed: number; learned: number }>();
  for (const d of days) {
    const cur = map.get(d.date) ?? { reviewed: 0, learned: 0 };
    cur.reviewed += d.reviewed;
    cur.learned += d.learned;
    map.set(d.date, cur);
  }
  return map;
}
