import { getSessionUser } from "@/lib/auth";
import { sqlite } from "@/lib/server-db";
import { NextRequest, NextResponse } from "next/server";

/**
 * local-first 同步中继：服务端不是权威源，
 * 与客户端使用同一条 LWW 收敛规则（last 新者胜，同时间戳比 deviceId）。
 */
export async function GET(req: NextRequest) {
  const user = await getSessionUser(req);
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const reviews = sqlite
    .prepare("SELECT word,ease,interval,due,reps,lapses,last,device FROM reviews WHERE userId=?")
    .all(user.id);
  const days = sqlite
    .prepare("SELECT date,deviceId as device,reviewed,learned FROM daily_stats WHERE userId=?")
    .all(user.id);
  // since：客户端当日起始时间戳，用于补传今日已背列表（跨设备/历史回填）
  const since = Number(req.nextUrl.searchParams.get("since") ?? 0);
  const events =
    since > 0
      ? sqlite
          .prepare(
            "SELECT clientId,word,quality,mode,isNew,ts FROM review_events WHERE userId=? AND ts>=?"
          )
          .all(user.id, since)
      : [];
  return NextResponse.json({ reviews, days, events });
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
  const reviews: {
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

  const insertEvent = sqlite.prepare(
    "INSERT OR IGNORE INTO review_events(userId,clientId,word,quality,mode,isNew,ts) VALUES(?,?,?,?,?,?,?)"
  );
  const upsertReview = sqlite.prepare(`
    INSERT INTO reviews(userId,word,ease,interval,due,reps,lapses,last,device)
    VALUES(?,?,?,?,?,?,?,?,?)
    ON CONFLICT(userId,word) DO UPDATE SET
      ease=excluded.ease, interval=excluded.interval, due=excluded.due,
      reps=excluded.reps, lapses=excluded.lapses, last=excluded.last, device=excluded.device
    WHERE excluded.last > reviews.last
       OR (excluded.last = reviews.last AND excluded.device > reviews.device)
  `);
  const upsertDay = sqlite.prepare(`
    INSERT INTO daily_stats(userId,date,deviceId,reviewed,learned,updatedAt)
    VALUES(?,?,?,?,?,?)
    ON CONFLICT(userId,date,deviceId) DO UPDATE SET
      reviewed=max(reviewed,excluded.reviewed),
      learned=max(learned,excluded.learned),
      updatedAt=excluded.updatedAt
  `);

  const now = Date.now();
  sqlite.transaction(() => {
    for (const e of events)
      insertEvent.run(user.id, e.clientId, e.word, e.quality, e.mode, e.isNew ? 1 : 0, e.ts);
    for (const r of reviews)
      upsertReview.run(
        user.id,
        r.word,
        r.ease,
        r.interval,
        r.due,
        r.reps,
        r.lapses,
        r.last,
        r.device ?? ""
      );
    for (const d of days) upsertDay.run(user.id, d.date, d.device, d.reviewed, d.learned, now);
  })();

  return NextResponse.json({ ok: true });
}
