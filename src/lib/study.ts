import { nanoid } from "nanoid";
import {
  aggregateDays,
  db,
  getTodayLog,
  todayKey,
  type DayLog,
  type Review,
  type StudyLog,
} from "./db";
import { getDeviceId } from "./device";
import { schedule } from "./srs";
import { enqueueGrade } from "./sync";
import { levelRank, type Card } from "./types";

export interface QueueItem {
  card: Card;
  review?: Review;
  isNew: boolean;
}

/**
 * 今日已学新词数：由 studyLog（append-only 的评分事件）派生，按词去重。
 * 不读 dayLogs 按设备累加的计数器——那种计数会因旧客户端/失败上传缺行而漂移，
 * 导致两端「第 N 组 · x/20」各自不同。
 */
export function countTodayNew(logs: StudyLog[]): number {
  const words = new Set<string>();
  for (const l of logs) if (l.isNew) words.add(l.word);
  return words.size;
}

/** 组装今日学习队列：到期复习 + 每日新词（新词配额跨设备合计） */
export async function buildQueue(
  cards: Card[],
  dailyNew: number,
  now = Date.now()
): Promise<QueueItem[]> {
  const reviews = await db.reviews.toArray();
  const reviewMap = new Map(reviews.map((r) => [r.word, r]));
  const due = reviews.filter((r) => r.due <= now).sort((a, b) => a.due - b.due);

  const logs = await db.studyLog.where("date").equals(todayKey()).toArray();
  const learnedToday = countTodayNew(logs);
  // 以每日新词数为一组：背完一组立即开放下一组
  const remainNew = Math.max(0, dailyNew - (learnedToday % dailyNew));
  const fresh = cards
    .filter((c) => !reviewMap.has(c.word))
    .sort((a, b) => levelRank(a.level) - levelRank(b.level) || a.word.localeCompare(b.word))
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

/** 组进度：组号从 1 起，done 为本组已背新词数 */
export function groupProgress(learnedToday: number, dailyNew: number) {
  return { group: Math.floor(learnedToday / dailyNew) + 1, done: learnedToday % dailyNew };
}

/** 打分：本地先写（真值）→ outbox 异步同步 */
export async function gradeWord(
  word: string,
  quality: 1 | 3 | 5,
  isNew: boolean,
  mode: "flash" | "spell" = "flash"
) {
  const device = getDeviceId();
  const prev = await db.reviews.get(word);
  const next: Review = { ...schedule(prev, word, quality), device };
  await db.reviews.put(next);

  const day: DayLog = await getTodayLog();
  day.reviewed += 1;
  if (isNew && !prev) day.learned += 1;
  await db.dayLogs.put(day);

  const event = {
    clientId: nanoid(),
    word,
    quality,
    mode,
    isNew: isNew && !prev,
    ts: Date.now(),
  };
  await db.studyLog.put({
    clientId: event.clientId,
    date: todayKey(),
    word,
    ts: event.ts,
    mode,
    quality,
    isNew: event.isNew,
  });
  await enqueueGrade(event, next, day);
}

/** 连续打卡天数（跨设备聚合；今天还没学则从昨天往前算） */
export function streak(days: DayLog[], now = new Date()): number {
  const map = aggregateDays(days);
  let n = 0;
  const d = new Date(now);
  if (!map.get(todayKey(d))?.reviewed) d.setDate(d.getDate() - 1);
  while ((map.get(todayKey(d))?.reviewed ?? 0) > 0) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}
