import { getSessionUser } from "@/lib/auth";
import { sqlite } from "@/lib/server-db";
import { NextRequest, NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  const user = await getSessionUser(req);
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const reviews = sqlite
    .prepare("SELECT word,ease,interval,due,reps,lapses,last FROM reviews WHERE userId=?")
    .all(user.id);
  return NextResponse.json({ reviews });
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
  }[] = body.reviews ?? [];

  const insertEvent = sqlite.prepare(
    "INSERT OR IGNORE INTO review_events(userId,clientId,word,quality,mode,isNew,ts) VALUES(?,?,?,?,?,?,?)"
  );
  const upsertReview = sqlite.prepare(`
    INSERT INTO reviews(userId,word,ease,interval,due,reps,lapses,last)
    VALUES(?,?,?,?,?,?,?,?)
    ON CONFLICT(userId,word) DO UPDATE SET
      ease=excluded.ease, interval=excluded.interval, due=excluded.due,
      reps=excluded.reps, lapses=excluded.lapses, last=excluded.last
    WHERE excluded.last >= reviews.last
  `);

  sqlite.transaction(() => {
    for (const e of events)
      insertEvent.run(user.id, e.clientId, e.word, e.quality, e.mode, e.isNew ? 1 : 0, e.ts);
    for (const r of reviews)
      upsertReview.run(user.id, r.word, r.ease, r.interval, r.due, r.reps, r.lapses, r.last);
  })();

  return NextResponse.json({ ok: true });
}
