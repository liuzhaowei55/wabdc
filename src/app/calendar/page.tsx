"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  buildMonthCells,
  canGoNext,
  formatDateLabel,
  formatTodayKey,
  monthSummary,
  shiftMonth,
  type MonthView,
} from "@/lib/calendar";
import { aggregateDays, db, todayKey } from "@/lib/db";
import { useMounted } from "@/lib/useMounted";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"];

export default function CalendarPage() {
  const mounted = useMounted();
  const days = useLiveQuery(() => db.dayLogs.toArray(), [], undefined);
  const [view, setView] = useState<MonthView | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    if (!mounted) return;
    const now = new Date();
    setView((v) => v ?? { year: now.getFullYear(), month: now.getMonth() });
    setSelected((s) => s ?? todayKey(now));
  }, [mounted]);

  const dayMap = useMemo(() => aggregateDays(days ?? []), [days]);

  const grid = useMemo(() => {
    if (!view || !mounted) return null;
    return buildMonthCells(view.year, view.month, new Date(), dayMap);
  }, [view, mounted, dayMap]);

  const summary = useMemo(
    () => (view ? monthSummary(view.year, view.month, dayMap) : null),
    [view, dayMap]
  );

  const selectedCount = selected ? (dayMap.get(selected) ?? { reviewed: 0, learned: 0 }) : null;
  const isCurrentMonth =
    mounted && view
      ? view.year === new Date().getFullYear() && view.month === new Date().getMonth()
      : false;

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">
          Calendar
        </p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight">日历</h1>
      </header>

      {view && summary ? (
        <div className="grid grid-cols-3 gap-3">
          {[
            ["打卡", `${summary.studiedDays} 天`],
            ["背词", `${summary.totalReviewed}`],
            ["新词", `${summary.totalNew}`],
          ].map(([label, value]) => (
            <div key={label} className="rounded-3xl border border-border p-4">
              <p className="text-xl font-semibold tabular-nums">{value}</p>
              <p className="mt-1 text-xs text-muted-foreground">本月{label}</p>
            </div>
          ))}
        </div>
      ) : (
        <div className="h-[92px] animate-pulse rounded-3xl bg-muted/40" />
      )}

      <section className="rounded-3xl border border-border p-4">
        <div className="flex items-center justify-between">
          <button
            type="button"
            aria-label="上个月"
            onClick={() => view && setView(shiftMonth(view, -1))}
            className="inline-flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors active:bg-muted"
          >
            <ChevronLeft className="size-5" />
          </button>
          <h2 className="text-base font-medium tabular-nums">
            {view ? `${view.year}年${view.month + 1}月` : "…"}
          </h2>
          <button
            type="button"
            aria-label="下个月"
            disabled={!view || !mounted || !canGoNext(view, new Date())}
            onClick={() => view && setView(shiftMonth(view, 1))}
            className="inline-flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors active:bg-muted disabled:opacity-25"
          >
            <ChevronRight className="size-5" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-7 gap-1.5 text-center text-[11px] text-muted-foreground">
          {WEEKDAYS.map((w) => (
            <span key={w}>{w}</span>
          ))}
        </div>

        {grid ? (
          <div className="mt-2 grid grid-cols-7 gap-1.5">
            {grid.map((cell, i) => {
              if (!cell) return <span key={`empty-${i}`} className="aspect-square" />;
              const active = selected === cell.date;
              return (
                <button
                  key={cell.date}
                  type="button"
                  disabled={cell.isFuture}
                  aria-label={
                    cell.studied
                      ? `${formatDateLabel(cell.date)}，已背 ${cell.reviewed} 词`
                      : `${formatDateLabel(cell.date)}，未学习`
                  }
                  aria-pressed={active}
                  onClick={() => setSelected(cell.date)}
                  className={cn(
                    "flex aspect-square flex-col items-center justify-center rounded-2xl border text-sm transition-colors",
                    cell.studied
                      ? "border-foreground bg-foreground text-background"
                      : "border-border text-foreground/70 active:bg-muted",
                    cell.isFuture && "border-transparent text-muted-foreground/30",
                    cell.isToday && !cell.studied && "border-foreground",
                    cell.isToday &&
                      cell.studied &&
                      "ring-1 ring-foreground ring-offset-2 ring-offset-background",
                    active && "outline outline-2 outline-offset-2 outline-muted-foreground/50"
                  )}
                >
                  <span className="text-[13px] font-medium leading-none tabular-nums">
                    {cell.day}
                  </span>
                  {cell.studied && (
                    <span className="mt-1 text-[10px] leading-none tabular-nums opacity-80">
                      {cell.reviewed}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="mt-2 h-64 animate-pulse rounded-2xl bg-muted/30" />
        )}

        {!isCurrentMonth && (
          <div className="mt-4 flex justify-center">
            <button
              type="button"
              onClick={() => {
                const now = new Date();
                setView({ year: now.getFullYear(), month: now.getMonth() });
                setSelected(todayKey(now));
              }}
              className="inline-flex h-9 items-center rounded-full border border-border px-4 text-xs font-medium text-muted-foreground transition-colors active:bg-muted"
            >
              回到本月
            </button>
          </div>
        )}
      </section>

      {selected && selectedCount && (
        <section className="rounded-3xl border border-border px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-widest text-muted-foreground">
                {selected === todayKey() ? "今天" : "当日"}
              </p>
              <p className="mt-1 text-base font-medium">{formatDateLabel(selected)}</p>
            </div>
            <p className="text-right text-sm font-medium tabular-nums">
              {selectedCount.reviewed > 0 ? `已背 ${selectedCount.reviewed} 词` : "未学习"}
            </p>
          </div>
          {selectedCount.reviewed > 0 && (
            <p className="mt-2 text-xs text-muted-foreground">
              新词 {selectedCount.learned} · 复习{" "}
              {Math.max(0, selectedCount.reviewed - selectedCount.learned)}
            </p>
          )}
          {selected === formatTodayKey(new Date()) && (
            <Link
              href="/today"
              className="mt-4 inline-flex h-9 items-center rounded-full bg-primary px-4 text-xs font-medium text-primary-foreground transition-opacity active:opacity-80"
            >
              查看今日已背
            </Link>
          )}
        </section>
      )}
    </div>
  );
}
