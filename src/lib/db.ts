import { Dexie, type Table } from "dexie";

export interface Review {
  word: string; // 主键
  ease: number;
  interval: number; // 天
  due: number; // 时间戳
  reps: number;
  lapses: number;
  last: number;
}

export interface DayLog {
  date: string; // YYYY-MM-DD
  reviewed: number;
  learned: number; // 当日新学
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
}

class VocabDB extends Dexie {
  reviews!: Table<Review, string>;
  days!: Table<DayLog, string>;
  kv!: Table<Kv, string>;
  outbox!: Table<OutboxItem, number>;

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
