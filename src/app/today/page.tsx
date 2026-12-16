"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { ChevronLeft } from "lucide-react";
import { WordDetail } from "@/components/WordDetail";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { db, getDailyNew, todayKey, type StudyLog } from "@/lib/db";
import { groupProgress } from "@/lib/study";
import { useMounted } from "@/lib/useMounted";
import { useVocab } from "@/lib/vocab";
import { cn } from "@/lib/utils";

export default function TodayPage() {
  const { loading, byWord } = useVocab();
  const mounted = useMounted();
  const [dailyNew, setDailyNewState] = useState(20);
  const [detailWord, setDetailWord] = useState<string | null>(null);

  const logs = useLiveQuery(
    () => db.studyLog.where("date").equals(todayKey()).toArray(),
    [],
    undefined
  );

  useEffect(() => {
    getDailyNew().then(setDailyNewState);
  }, []);

  const words = useMemo(() => {
    const map = new Map<string, StudyLog>();
    for (const l of logs ?? []) {
      const cur = map.get(l.word);
      if (!cur || l.ts > cur.ts) map.set(l.word, l);
    }
    return [...map.values()].sort((a, b) => b.ts - a.ts);
  }, [logs]);

  const newCount = words.filter((w) => w.isNew).length;
  const { group, done } = groupProgress(newCount, dailyNew);
  const detailCard = detailWord ? byWord.get(detailWord) : undefined;

  const dateLabel = mounted
    ? new Date().toLocaleDateString("zh-CN", {
        month: "long",
        day: "numeric",
        weekday: "long",
      })
    : "";

  return (
    <div className="space-y-6">
      <Link
        href="/"
        aria-label="返回今日任务"
        className="-ml-2 inline-flex size-10 items-center justify-center rounded-full text-muted-foreground transition-colors active:bg-muted"
      >
        <ChevronLeft className="size-5" />
      </Link>

      <header>
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">
          {dateLabel}
        </p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight">今日已背</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {logs === undefined
            ? "统计中…"
            : `共 ${words.length} 词 · 新词 ${newCount} · 复习 ${words.length - newCount}`}
        </p>
      </header>

      <div className="flex items-center justify-between rounded-3xl border border-border px-5 py-4">
        <span className="text-xs uppercase tracking-widest text-muted-foreground">当前分组</span>
        <span className="text-sm font-medium tabular-nums">
          第 {group} 组 · {done}/{dailyNew}
        </span>
      </div>

      {words.length > 0 ? (
        <ul className="divide-y divide-border rounded-3xl border border-border">
          {words.map((l) => (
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
      ) : (
        <div className="rounded-3xl border border-dashed border-border px-5 py-10 text-center">
          <p className="text-sm text-muted-foreground">
            {logs === undefined ? "加载中…" : "今天还没背单词"}
          </p>
          <Link
            href="/learn"
            className="mt-5 inline-flex h-11 items-center rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground transition-opacity active:opacity-80"
          >
            去学习
          </Link>
        </div>
      )}

      {loading && <p className="text-xs text-muted-foreground/70">词库加载中…</p>}

      <Dialog open={detailWord !== null} onOpenChange={(o) => !o && setDetailWord(null)}>
        <DialogContent className="max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-2xl">{detailWord}</DialogTitle>
            <DialogDescription className="sr-only">单词详情</DialogDescription>
          </DialogHeader>
          {detailCard && <WordDetail card={detailCard} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
