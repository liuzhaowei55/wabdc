import { reviewEvents, reviews, user as userTable } from "@/db/schema";
import { getSessionUser, isAdmin } from "@/lib/auth";
import { db } from "@/lib/server-db";
import { count, desc, eq, sql } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  const user = await getSessionUser(req);
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!isAdmin(user)) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const users = db.select({ c: count() }).from(userTable).get();
  const events = db.select({ c: count() }).from(reviewEvents).get();
  const learned = db.select({ c: count() }).from(reviews).get();
  const activeDays = db
    .select({
      c: sql<number>`count(distinct date(${reviewEvents.ts} / 1000, 'unixepoch', '+8 hours'))`,
    })
    .from(reviewEvents)
    .get();
  const dayExpr = sql<string>`date(${reviewEvents.ts} / 1000, 'unixepoch', '+8 hours')`;
  const last14 = db
    .select({
      d: dayExpr,
      c: count(),
    })
    .from(reviewEvents)
    .groupBy(dayExpr)
    .orderBy(desc(dayExpr))
    .limit(14)
    .all();
  const topWrong = db
    .select({ word: reviewEvents.word, c: count() })
    .from(reviewEvents)
    .where(eq(reviewEvents.quality, 1))
    .groupBy(reviewEvents.word)
    .orderBy(desc(count(reviewEvents.id)))
    .limit(50)
    .all();
  const perUser = db
    .select({
      email: userTable.email,
      createdAt: userTable.createdAt,
      events: count(reviewEvents.id),
      words: sql<number>`(SELECT COUNT(*) FROM reviews r WHERE r.userId = ${userTable.id})`,
    })
    .from(userTable)
    .leftJoin(reviewEvents, eq(reviewEvents.userId, userTable.id))
    .groupBy(userTable.id)
    .orderBy(desc(count(reviewEvents.id)))
    .all();

  return NextResponse.json({
    users: users?.c ?? 0,
    events: events?.c ?? 0,
    learned: learned?.c ?? 0,
    activeDays: activeDays?.c ?? 0,
    last14,
    topWrong,
    perUser,
  });
}
