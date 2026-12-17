import { dailyStats, reviewEvents, reviews } from "@/db/schema";
import { getSessionUser } from "@/lib/auth";
import { db } from "@/lib/server-db";
import { and, eq, gte, sql } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";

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

  const body = await req.json();
  const events: {
    clientId: string;
    word: string;
    quality: number;
    mode: string;
    isNew: boolean;
    ts: number;
  }[] = body.events ?? [];
  const reviewRows: {
    word: string;
    ease: number;
    interval: number;
    due: number;
    reps: number;
    lapses: number;
    last: number;
    device?: string;
  }[] = body.reviews ?? [];
  const days: { date: string; device: string; reviewed: number; learned: number }[] =
    body.days ?? [];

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
          device: r.device ?? "",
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
