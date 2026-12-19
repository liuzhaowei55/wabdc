import { dailyStats, reviewEvents, reviews } from "@/db/schema";
import { getSessionUser } from "@/lib/auth";
import { db } from "@/lib/server-db";
import { and, eq, gte, sql } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";

const MAX_BODY_BYTES = 5 * 1024 * 1024;
const MAX_EVENTS = 1000;
const MAX_REVIEWS = 10000;
const MAX_DAYS = 5000;
const MAX_TEXT = 128;
const MAX_COUNT = 1_000_000;

interface SyncEvent {
  clientId: string;
  word: string;
  quality: number;
  mode: string;
  isNew: boolean;
  ts: number;
}

interface SyncReview {
  word: string;
  ease: number;
  interval: number;
  due: number;
  reps: number;
  lapses: number;
  last: number;
  device: string;
}

interface SyncDay {
  date: string;
  device: string;
  reviewed: number;
  learned: number;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isText(v: unknown, max = MAX_TEXT): v is string {
  return typeof v === "string" && v.trim().length > 0 && v.length <= max;
}

function isSafeInt(v: unknown, min: number, max: number): v is number {
  return typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max;
}

function parseEvent(v: unknown): SyncEvent | null {
  if (!isRecord(v)) return null;
  const { clientId, word, quality, mode, isNew, ts } = v;
  if (
    !isText(clientId) ||
    !isText(word) ||
    !isSafeInt(quality, 1, 5) ||
    !isText(mode, 32) ||
    typeof isNew !== "boolean" ||
    !isSafeInt(ts, 0, Number.MAX_SAFE_INTEGER)
  ) {
    return null;
  }
  return { clientId, word, quality, mode, isNew, ts };
}

function parseReview(v: unknown): SyncReview | null {
  if (!isRecord(v)) return null;
  const { word, ease, interval, due, reps, lapses, last, device } = v;
  const deviceText = device === undefined ? "" : device;
  if (
    !isText(word) ||
    typeof ease !== "number" ||
    !Number.isFinite(ease) ||
    ease < 0 ||
    ease > 100 ||
    !isSafeInt(interval, 0, 365000) ||
    !isSafeInt(due, 0, Number.MAX_SAFE_INTEGER) ||
    !isSafeInt(reps, 0, MAX_COUNT) ||
    !isSafeInt(lapses, 0, MAX_COUNT) ||
    !isSafeInt(last, 0, Number.MAX_SAFE_INTEGER) ||
    typeof deviceText !== "string" ||
    deviceText.length > MAX_TEXT
  ) {
    return null;
  }
  return { word, ease, interval, due, reps, lapses, last, device: deviceText };
}

function parseDay(v: unknown): SyncDay | null {
  if (!isRecord(v)) return null;
  const { date, device, reviewed, learned } = v;
  if (
    !isText(date, 10) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !isText(device) ||
    !isSafeInt(reviewed, 0, MAX_COUNT) ||
    !isSafeInt(learned, 0, MAX_COUNT)
  ) {
    return null;
  }
  return { date, device, reviewed, learned };
}

function badRequest(message: string) {
  return NextResponse.json({ error: message }, { status: 400 });
}

type BodyResult = { ok: true; text: string } | { ok: false; status: 400 | 413; error: string };

async function readLimitedBody(req: NextRequest, maxBytes: number): Promise<BodyResult> {
  if (!req.body) return { ok: true, text: "" };
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return { ok: false, status: 413, error: "payload too large" };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, status: 400, error: "failed to read body" };
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder().decode(merged) };
}

/**
 * local-first 同步中继：服务端不是权威源，
 * 与客户端使用同一条 LWW 收敛规则（last 新者胜，同时间戳比 deviceId）。
 */
export async function GET(req: NextRequest) {
  const user = await getSessionUser(req);
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const reviewRows = db
    .select({
      word: reviews.word,
      ease: reviews.ease,
      interval: reviews.interval,
      due: reviews.due,
      reps: reviews.reps,
      lapses: reviews.lapses,
      last: reviews.last,
      device: reviews.device,
    })
    .from(reviews)
    .where(eq(reviews.userId, user.id))
    .all();
  const days = db
    .select({
      date: dailyStats.date,
      device: dailyStats.deviceId,
      reviewed: dailyStats.reviewed,
      learned: dailyStats.learned,
    })
    .from(dailyStats)
    .where(eq(dailyStats.userId, user.id))
    .all();
  // since：客户端当日起始时间戳，用于补传今日已背列表（跨设备/历史回填）
  const since = Number(req.nextUrl.searchParams.get("since") ?? 0);
  const events =
    since > 0
      ? db
          .select({
            clientId: reviewEvents.clientId,
            word: reviewEvents.word,
            quality: reviewEvents.quality,
            mode: reviewEvents.mode,
            isNew: reviewEvents.isNew,
            ts: reviewEvents.ts,
          })
          .from(reviewEvents)
          .where(and(eq(reviewEvents.userId, user.id), gte(reviewEvents.ts, since)))
          .all()
      : [];
  return NextResponse.json({ reviews: reviewRows, days, events });
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser(req);
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const bodyResult = await readLimitedBody(req, MAX_BODY_BYTES);
  if (!bodyResult.ok) {
    return NextResponse.json({ error: bodyResult.error }, { status: bodyResult.status });
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(bodyResult.text);
  } catch {
    return badRequest("invalid json");
  }
  if (!isRecord(parsed)) return badRequest("invalid body");

  const rawEvents = parsed.events === undefined ? [] : parsed.events;
  const rawReviews = parsed.reviews === undefined ? [] : parsed.reviews;
  const rawDays = parsed.days === undefined ? [] : parsed.days;
  if (!Array.isArray(rawEvents) || !Array.isArray(rawReviews) || !Array.isArray(rawDays)) {
    return badRequest("events, reviews and days must be arrays");
  }
  if (rawEvents.length > MAX_EVENTS) return badRequest(`events exceeds limit (${MAX_EVENTS})`);
  if (rawReviews.length > MAX_REVIEWS) return badRequest(`reviews exceeds limit (${MAX_REVIEWS})`);
  if (rawDays.length > MAX_DAYS) return badRequest(`days exceeds limit (${MAX_DAYS})`);

  const events: SyncEvent[] = [];
  for (let i = 0; i < rawEvents.length; i++) {
    const event = parseEvent(rawEvents[i]);
    if (!event) return badRequest(`invalid events[${i}]`);
    events.push(event);
  }
  const reviewRows: SyncReview[] = [];
  for (let i = 0; i < rawReviews.length; i++) {
    const review = parseReview(rawReviews[i]);
    if (!review) return badRequest(`invalid reviews[${i}]`);
    reviewRows.push(review);
  }
  const days: SyncDay[] = [];
  for (let i = 0; i < rawDays.length; i++) {
    const day = parseDay(rawDays[i]);
    if (!day) return badRequest(`invalid days[${i}]`);
    days.push(day);
  }

  const now = Date.now();
  db.transaction((tx) => {
    for (const e of events) {
      tx.insert(reviewEvents)
        .values({
          userId: user.id,
          clientId: e.clientId,
          word: e.word,
          quality: e.quality,
          mode: e.mode,
          isNew: e.isNew,
          ts: e.ts,
        })
        .onConflictDoNothing({ target: [reviewEvents.userId, reviewEvents.clientId] })
        .run();
    }
    for (const r of reviewRows) {
      tx.insert(reviews)
        .values({
          userId: user.id,
          word: r.word,
          ease: r.ease,
          interval: r.interval,
          due: r.due,
          reps: r.reps,
          lapses: r.lapses,
          last: r.last,
          device: r.device,
        })
        .onConflictDoUpdate({
          target: [reviews.userId, reviews.word],
          set: {
            ease: sql`excluded.ease`,
            interval: sql`excluded.interval`,
            due: sql`excluded.due`,
            reps: sql`excluded.reps`,
            lapses: sql`excluded.lapses`,
            last: sql`excluded.last`,
            device: sql`excluded.device`,
          },
          setWhere: sql`excluded.last > reviews.last OR (excluded.last = reviews.last AND excluded.device > reviews.device)`,
        })
        .run();
    }
    for (const d of days) {
      tx.insert(dailyStats)
        .values({
          userId: user.id,
          date: d.date,
          deviceId: d.device,
          reviewed: d.reviewed,
          learned: d.learned,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [dailyStats.userId, dailyStats.date, dailyStats.deviceId],
          set: {
            reviewed: sql`max(reviewed, excluded.reviewed)`,
            learned: sql`max(learned, excluded.learned)`,
            updatedAt: now,
          },
        })
        .run();
    }
  });

  return NextResponse.json({ ok: true });
}
