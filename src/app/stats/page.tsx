"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { ChevronRight, Flame } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { aggregateDays, db, todayKey } from "@/lib/db";
import { isMastered } from "@/lib/srs";
import { streak } from "@/lib/study";
import { LEVELS } from "@/lib/types";
import { useMounted } from "@/lib/useMounted";
import { useVocab } from "@/lib/vocab";

export default function StatsPage() {
  const { cards } = useVocab();
  const mounted = useMounted();
  const reviews = useLiveQuery(() => db.reviews.toArray(), [], []);
  const days = useLiveQuery(() => db.dayLogs.toArray(), [], []);

  const learned = reviews.length;
  const mastered = reviews.filter(isMastered).length;
  const learning = learned - mastered;
  const streakDays = mounted ? streak(days) : 0;

  const last14 = useMemo(() => {
    if (!mounted) return [];
    const map = aggregateDays(days);
    const out: { label: string; count: number; today: boolean }[] = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      out.push({
        label: String(d.getDate()),
        count: map.get(todayKey(d))?.reviewed ?? 0,
        today: i === 0,
      });
    }
    return out;
  }, [days, mounted]);
  const maxCount = Math.max(1, ...last14.map((d) => d.count));

  const byLevel = useMemo(() => {
    const learnedSet = new Set(reviews.map((r) => r.word));
    return LEVELS.map((l) => {
      const total = cards.filter((c) => c.level === l).length;
      const done = cards.filter((c) => c.level === l && learnedSet.has(c.word)).length;
      return { level: l, total, done };
    });
  }, [cards, reviews]);

  return (
    <div className="space-y-8">
      <header>
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">
          Progress
        </p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight">统计</h1>
      </header>

      <div className="grid grid-cols-3 gap-3">
        {[
          ["已学", learned],
          ["掌握", mastered],
          ["学习中", learning],
        ].map(([label, n]) => (
          <div key={label} className="rounded-3xl border border-border p-4">
            <p className="text-3xl font-semibold tabular-nums">{n}</p>
            <p className="mt-1 text-xs text-muted-foreground">{label}</p>
          </div>
        ))}
      </div>

      <Link
        href="/calendar"
        className="flex items-center justify-between rounded-3xl border border-border px-5 py-4 transition-colors active:bg-muted"
      >
        <span>
          <span className="block text-sm font-medium">学习日历</span>
          <span className="mt-0.5 block text-xs text-muted-foreground">查看每日背词记录与打卡</span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
      </Link>

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium">近 14 天复习量</h2>
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <Flame className="size-3.5" /> 连续 {streakDays} 天
          </span>
        </div>
        <div className="flex h-28 items-end gap-1.5">
          {last14.map((d, i) => (
            <div key={i} className="flex flex-1 flex-col items-center gap-1">
              <div
                className={
                  d.today
                    ? "w-full rounded-sm bg-primary"
                    : "w-full rounded-sm bg-muted-foreground/25"
                }
                style={{
                  height: `${Math.max(3, (d.count / maxCount) * 96)}px`,
                }}
                title={`${d.count} 次`}
              />
              <span className="text-[9px] tabular-nums text-muted-foreground/70">{d.label}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-sm font-medium">各级别进度</h2>
        <div className="space-y-3">
          {byLevel.map(({ level, total, done }) => (
            <div key={level} className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="font-medium uppercase">{level}</span>
                <span className="tabular-nums text-muted-foreground">
                  {done} / {total}
                </span>
              </div>
              <Progress value={total ? (done / total) * 100 : 0} />
            </div>
          ))}
        </div>
      </section>

      <p className="border-t border-border pt-4 text-xs leading-relaxed text-muted-foreground/70">
        {
          "掌握标准：复习间隔 ≥ 21 天。游客进度仅保存在本机浏览器（IndexedDB），清除浏览器数据会丢失；登录并同步后，重新登录可恢复云端进度（未同步的本地记录除外）。"
        }
      </p>
    </div>
  );
}
