import { getSessionUser, isAdmin } from "@/lib/auth";
import { sqlite } from "@/lib/server-db";
import { NextRequest, NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  const user = await getSessionUser(req);
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!isAdmin(user)) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const users = sqlite.prepare("SELECT COUNT(*) c FROM user").get() as { c: number };
  const events = sqlite.prepare("SELECT COUNT(*) c FROM review_events").get() as { c: number };
  const learned = sqlite.prepare("SELECT COUNT(*) c FROM reviews").get() as { c: number };
  const activeDays = sqlite
    .prepare("SELECT COUNT(DISTINCT date(ts/1000,'unixepoch','+8 hours')) c FROM review_events")
    .get() as { c: number };
  const last14 = sqlite
    .prepare(`
    SELECT date(ts/1000,'unixepoch','+8 hours') d, COUNT(*) c
    FROM review_events GROUP BY d ORDER BY d DESC LIMIT 14
  `)
    .all();
  const topWrong = sqlite
    .prepare(`
    SELECT word, COUNT(*) c FROM review_events WHERE quality=1
    GROUP BY word ORDER BY c DESC LIMIT 50
  `)
    .all();
  const perUser = sqlite
    .prepare(`
    SELECT u.email, u.createdAt,
      COUNT(e.id) events,
      (SELECT COUNT(*) FROM reviews r WHERE r.userId=u.id) words
    FROM user u LEFT JOIN review_events e ON e.userId=u.id
    GROUP BY u.id ORDER BY events DESC
  `)
    .all();

  return NextResponse.json({
    users: users.c,
    events: events.c,
    learned: learned.c,
    activeDays: activeDays.c,
    last14,
    topWrong,
    perUser,
  });
}
