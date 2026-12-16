import { db, todayKey, type DayLog, type Review } from "./db";
import { schedule } from "./srs";
import { enqueueGrade } from "./sync";
import { levelRank, type Card } from "./types";

export interface QueueItem {
  card: Card;
  review?: Review;
  isNew: boolean;
}

/** 组装今日学习队列：到期复习 + 每日新词 */
export async function buildQueue(
  cards: Card[],
  dailyNew: number,
  now = Date.now()
): Promise<QueueItem[]> {
  const reviews = await db.reviews.toArray();
  const reviewMap = new Map(reviews.map((r) => [r.word, r]));
  const due = reviews
    .filter((r) => r.due <= now)
    .sort((a, b) => a.due - b.due);

  const today = (await db.days.get(todayKey())) ?? {
    date: todayKey(),
    reviewed: 0,
    learned: 0,
  };
  const remainNew = Math.max(0, dailyNew - today.learned);
  const fresh = cards
    .filter((c) => !reviewMap.has(c.word))
    .sort(
      (a, b) => levelRank(a.level) - levelRank(b.level) || a.word.localeCompare(b.word)
    )
    .slice(0, remainNew);

  const byWord = new Map(cards.map((c) => [c.word, c]));
  const queue: QueueItem[] = [];
  for (const r of due) {
    const card = byWord.get(r.word);
    if (card) queue.push({ card, review: r, isNew: false });
  }
  for (const c of fresh) queue.push({ card: c, isNew: true });
  return queue;
}

/** 打分并落库（本地 + 服务端 outbox 双写，含当日统计） */
export async function gradeWord(
  word: string,
  quality: 1 | 3 | 5,
  isNew: boolean,
  mode: "flash" | "spell" = "flash"
) {
  const prev = await db.reviews.get(word);
  const next = schedule(prev, word, quality);
  await db.reviews.put(next);
  const key = todayKey();
  const day: DayLog = (await db.days.get(key)) ?? {
    date: key,
    reviewed: 0,
    learned: 0,
  };
  day.reviewed += 1;
  if (isNew && !prev) day.learned += 1;
  await db.days.put(day);
  await enqueueGrade(
    {
      clientId: crypto.randomUUID(),
      word,
      quality,
      mode,
      isNew: isNew && !prev,
      ts: Date.now(),
    },
    next
  );
}

/** 连续打卡天数（今天还没学则从昨天往前算） */
export function streak(days: DayLog[], now = new Date()): number {
  const map = new Map(days.map((d) => [d.date, d.reviewed]));
  let n = 0;
  const d = new Date(now);
  if (!map.get(todayKey(d))) d.setDate(d.getDate() - 1);
  while ((map.get(todayKey(d)) ?? 0) > 0) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}