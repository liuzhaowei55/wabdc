"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { Flame, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Slider } from "@/components/ui/slider";
import { SyncStatus } from "@/components/SyncStatus";
import { WordDetail } from "@/components/WordDetail";
import { db, getDailyNew, setDailyNew, todayKey, type StudyLog } from "@/lib/db";
import { signOut, useSession } from "@/lib/auth-client";
import { groupProgress, streak } from "@/lib/study";
import { useMounted } from "@/lib/useMounted";
import { useVocab } from "@/lib/vocab";
import { cn } from "@/lib/utils";

export default function HomePage() {
  const { cards, meta, loading, byWord } = useVocab();
  const mounted = useMounted();
  const { data: session } = useSession();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [detailWord, setDetailWord] = useState<string | null>(null);
  const [dailyNew, setDailyNewState] = useState(20);

  const reviews = useLiveQuery(() => db.reviews.toArray(), [], undefined);
  const days = useLiveQuery(() => db.dayLogs.toArray(), [], undefined);
  const todayLogs = useLiveQuery(
    () => db.studyLog.where("date").equals(todayKey()).toArray(),
    [],
    undefined
  );

  useEffect(() => {
    getDailyNew().then(setDailyNewState);
  }, []);

  const dueCount = useMemo(
    () => (mounted ? (reviews ?? []).filter((r) => r.due <= Date.now()).length : 0),
    [reviews, mounted]
  );
  const learnedTotal = reviews?.length ?? 0;
  const newToday = useMemo(
    () =>
      mounted
        ? (days ?? []).filter((d) => d.date === todayKey()).reduce((s, d) => s + d.learned, 0)
        : 0,
    [days, mounted]
  );
  const newRemain = Math.max(0, dailyNew - (newToday % dailyNew));
  const newAvailable = Math.max(0, Math.min(newRemain, cards.length - learnedTotal));
  const taskTotal = dueCount + newAvailable;
  const streakDays = mounted ? streak(days ?? []) : 0;
  const { group, done } = groupProgress(newToday, dailyNew);

  const todayWords = useMemo(() => {
    const map = new Map<string, StudyLog>();
    for (const l of todayLogs ?? []) {
      const cur = map.get(l.word);
      if (!cur || l.ts > cur.ts) map.set(l.word, l);
    }
    return [...map.values()].sort((a, b) => b.ts - a.ts);
  }, [todayLogs]);
  const detailCard = detailWord ? byWord.get(detailWord) : undefined;

  const dateLabel = mounted
    ? new Date().toLocaleDateString("zh-CN", {
        month: "long",
        day: "numeric",
        weekday: "long",
      })
    : "";

  return (
    <div className="space-y-8">
      <header className="flex items-start justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">
            {dateLabel}
          </p>
          <h1 className="mt-2 text-4xl font-semibold tracking-tight">今日任务</h1>
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label="学习设置"
          onClick={() => setSettingsOpen(true)}
          className="mt-1 rounded-full"
        >
          <Settings2 />
        </Button>
      </header>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-3xl border border-border p-5">
          <p className="text-xs uppercase tracking-widest text-muted-foreground">待复习</p>
          <p className="mt-2 text-4xl font-semibold tabular-nums">
            {loading || reviews === undefined ? "–" : dueCount}
          </p>
        </div>
        <div className="rounded-3xl border border-border p-5">
          <p className="text-xs uppercase tracking-widest text-muted-foreground">新词</p>
          <p className="mt-2 text-4xl font-semibold tabular-nums">
            {loading || reviews === undefined ? "–" : newAvailable}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            第 {group} 组 · {done}/{dailyNew}
          </p>
        </div>
      </div>

      {taskTotal > 0 ? (
        <Link
          href="/learn"
          className="flex h-14 w-full items-center justify-center rounded-full bg-primary text-base font-medium text-primary-foreground transition-opacity active:opacity-80"
        >
          开始学习 · {taskTotal} 词
        </Link>
      ) : (
        <div className="flex h-14 w-full items-center justify-center rounded-full border border-border text-base font-medium text-muted-foreground">
          {loading ? "词库加载中…" : "今日任务已完成"}
        </div>
      )}

      <SyncStatus />

      <div className="flex items-center justify-between border-t border-border pt-5 text-sm text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <Flame className="size-4" />
          连续打卡 {streakDays} 天
        </span>
        <span>
          已学 {learnedTotal} / {cards.length || "…"} 词
        </span>
      </div>

      {mounted && todayWords.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-medium">今日已背 · {todayWords.length} 词</h2>
          <ul className="divide-y divide-border rounded-3xl border border-border">
            {todayWords.map((l) => (
              <li key={l.word}>
                <button
                  type="button"
                  onClick={() => setDetailWord(l.word)}
                  className="flex w-full items-center justify-between px-5 py-3 text-left transition-colors active:bg-muted"
                >
                  <span className="flex items-center gap-2">
                    <span className="text-base font-medium">{l.word}</span>
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[10px]",
                        l.isNew
                          ? "bg-primary text-primary-foreground"
                          : "border border-border text-muted-foreground"
                      )}
                    >
                      {l.isNew ? "新词" : "复习"}
                    </span>
                  </span>
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {new Date(l.ts).toLocaleTimeString("zh-CN", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {meta && (
        <p className="text-xs leading-relaxed text-muted-foreground/70">
          词库：Oxford 3000/5000（{meta.words} 词）· 释义/音标/发音来自 Oxford Learner&apos;s
          Dictionaries，中文释义来自 ECDICT。
        </p>
      )}

      <Dialog open={detailWord !== null} onOpenChange={(o) => !o && setDetailWord(null)}>
        <DialogContent className="max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-2xl">{detailWord}</DialogTitle>
            <DialogDescription className="sr-only">单词详情</DialogDescription>
          </DialogHeader>
          {detailCard && <WordDetail card={detailCard} />}
        </DialogContent>
      </Dialog>

      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>学习设置</DialogTitle>
            <DialogDescription>每日新词数量（复习量由记忆曲线决定）</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-center text-4xl font-semibold tabular-nums">{dailyNew}</p>
            <Slider
              min={5}
              max={50}
              step={5}
              value={dailyNew}
              onValueChange={(v) => {
                const n = Array.isArray(v) ? v[0] : v;
                setDailyNewState(n);
                setDailyNew(n);
              }}
            />
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>5</span>
              <span>50</span>
            </div>
          </div>
          <div className="flex items-center justify-between border-t border-border pt-4">
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">当前账号</p>
              <p className="truncate text-sm font-medium">
                {session?.user.email ?? "游客（未登录）"}
              </p>
            </div>
            {session ? (
              <Button
                variant="outline"
                className="shrink-0 rounded-full"
                onClick={async () => {
                  await signOut();
                  setSettingsOpen(false);
                }}
              >
                退出登录
              </Button>
            ) : (
              <Link
                href="/auth"
                className="shrink-0 rounded-full border border-border px-4 py-2 text-sm font-medium"
              >
                登录
              </Link>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
