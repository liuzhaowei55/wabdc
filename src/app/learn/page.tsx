"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, X } from "lucide-react";
import { AudioButton } from "@/components/AudioButton";
import { WordDetail, WordPhonetics } from "@/components/WordDetail";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { playWord } from "@/lib/audio";
import { getDailyNew } from "@/lib/db";
import { buildQueue, gradeWord, type QueueItem } from "@/lib/study";
import type { Card } from "@/lib/types";
import { useVocab } from "@/lib/vocab";
import { cn } from "@/lib/utils";

type Mode = "flash" | "spell";

export default function LearnPage() {
  const { cards, loading, loadCards } = useVocab();
  const [items, setItems] = useState<QueueItem<Card>[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [idx, setIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [mode, setMode] = useState<Mode>("flash");
  const [spell, setSpell] = useState("");
  const [spellResult, setSpellResult] = useState<"ok" | "bad" | null>(null);
  const [counts, setCounts] = useState({ again: 0, good: 0, easy: 0 });
  const requeued = useRef(new Map<string, number>());
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (loading || items !== null) return;
    let alive = true;
    void (async () => {
      try {
        const n = await getDailyNew();
        const queue = await buildQueue(cards, n);
        if (!queue.length) {
          if (alive) setItems([]);
          return;
        }
        const details = await loadCards(queue.map((q) => q.card.word));
        const full: QueueItem<Card>[] = [];
        for (const q of queue) {
          const card = details.get(q.card.word);
          if (!card) throw new Error(`missing detail: ${q.card.word}`);
          full.push({ ...q, card });
        }
        if (alive) setItems(full);
      } catch (e) {
        if (alive) setLoadError(String(e));
      }
    })();
    return () => {
      alive = false;
    };
  }, [loading, cards, items, loadCards]);

  const item = items?.[idx];

  // 拼写模式：换词或切入拼写时自动发音并聚焦输入框
  useEffect(() => {
    if (mode !== "spell" || !item) return;
    playWord(item.card, "uk");
    inputRef.current?.focus();
  }, [mode, item]);

  const advance = useCallback(() => {
    setIdx((i) => i + 1);
    setFlipped(false);
    setSpell("");
    setSpellResult(null);
  }, []);

  const applyGrade = useCallback(
    async (q: 1 | 3 | 5) => {
      if (!item) return;
      await gradeWord(item.card.word, q, item.isNew, mode);
      setCounts((c) => ({
        again: c.again + (q === 1 ? 1 : 0),
        good: c.good + (q === 3 ? 1 : 0),
        easy: c.easy + (q === 5 ? 1 : 0),
      }));
      if (q === 1) {
        const n = requeued.current.get(item.card.word) ?? 0;
        if (n < 2) {
          requeued.current.set(item.card.word, n + 1);
          setItems((arr) => (arr ? [...arr, { ...item, isNew: false }] : arr));
        }
      }
    },
    [item, mode]
  );

  const onFlashGrade = async (q: 1 | 3 | 5) => {
    await applyGrade(q);
    advance();
  };

  const onSpellCheck = async () => {
    if (!item || spellResult) return;
    const ok = spell.trim().toLowerCase() === item.card.word.trim().toLowerCase();
    setSpellResult(ok ? "ok" : "bad");
    await applyGrade(ok ? 5 : 1);
  };

  if (loadError) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-6 px-6 text-center">
        <p className="text-sm text-muted-foreground">词库详情加载失败，请检查网络后重试。</p>
        <Link
          href="/"
          className="flex h-12 items-center rounded-full border border-border px-8 text-sm font-medium"
        >
          返回首页
        </Link>
      </div>
    );
  }

  if (loading || items === null) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-sm text-muted-foreground">
        正在准备今日队列…
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-6">
        <p className="text-lg font-medium">今日任务已完成</p>
        <Link
          href="/"
          className="flex h-12 items-center rounded-full border border-border px-8 text-sm font-medium"
        >
          返回首页
        </Link>
      </div>
    );
  }

  if (!item) {
    const total = counts.again + counts.good + counts.easy;
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-8">
        <div className="text-center">
          <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">
            Session Complete
          </p>
          <h1 className="mt-3 text-4xl font-semibold tracking-tight">学习完成</h1>
        </div>
        <div className="grid w-full grid-cols-3 gap-3 text-center">
          {[
            ["认识", counts.easy],
            ["模糊", counts.good],
            ["不认识", counts.again],
          ].map(([label, n]) => (
            <div key={label} className="rounded-3xl border border-border p-4">
              <p className="text-2xl font-semibold tabular-nums">{n}</p>
              <p className="mt-1 text-xs text-muted-foreground">{label}</p>
            </div>
          ))}
        </div>
        <p className="text-sm text-muted-foreground">共复习 {total} 次</p>
        <Link
          href="/"
          className="flex h-12 items-center rounded-full bg-primary px-10 text-sm font-medium text-primary-foreground"
        >
          返回首页
        </Link>
      </div>
    );
  }

  const { card } = item;

  return (
    <div
      data-learn
      className="flex h-dvh flex-col gap-4 px-5 pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]"
    >
      <header className="flex shrink-0 items-center gap-3">
        <Link
          href="/"
          aria-label="退出学习"
          className="flex size-9 items-center justify-center rounded-full border border-border"
        >
          <X className="size-4" />
        </Link>
        <Progress value={(idx / items.length) * 100} className="flex-1" />
        <span className="text-xs tabular-nums text-muted-foreground">
          {idx + 1}/{items.length}
        </span>
      </header>

      <div className="flex shrink-0 justify-center">
        <div className="flex rounded-full border border-border p-0.5 text-xs font-medium">
          {(
            [
              ["flash", "闪卡"],
              ["spell", "拼写"],
            ] as const
          ).map(([m, label]) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setMode(m);
                setFlipped(false);
                setSpell("");
                setSpellResult(null);
              }}
              className={cn(
                "rounded-full px-4 py-1.5 transition-colors",
                mode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground"
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {mode === "flash" ? (
        <>
          {/* 卡面用 div：button 嵌套 button 属无效 HTML，内层发音按钮点击会失效 */}
          <div className="min-h-0 flex-1 overflow-y-auto rounded-3xl border border-border p-6 text-left">
            {!flipped ? (
              <div className="flex min-h-full flex-col items-center justify-center gap-5 text-center">
                <div className="flex gap-2">
                  <Badge variant="secondary" className="uppercase">
                    {card.level}
                  </Badge>
                  {item.isNew && <Badge variant="outline">新词</Badge>}
                </div>
                <p className="text-5xl font-semibold tracking-tight">{card.word}</p>
                <WordPhonetics card={card} className="justify-center gap-3" />
              </div>
            ) : (
              <div className="space-y-5">
                <p className="text-3xl font-semibold tracking-tight">{card.word}</p>
                <WordDetail card={card} />
              </div>
            )}
          </div>
          {flipped ? (
            <div className="grid shrink-0 grid-cols-3 gap-3">
              <Button
                variant="outline"
                className="h-13 rounded-full text-base"
                onClick={() => onFlashGrade(1)}
              >
                不认识
              </Button>
              <Button
                variant="secondary"
                className="h-13 rounded-full text-base"
                onClick={() => onFlashGrade(3)}
              >
                模糊
              </Button>
              <Button className="h-13 rounded-full text-base" onClick={() => onFlashGrade(5)}>
                认识
              </Button>
            </div>
          ) : (
            <Button
              className="h-13 w-full shrink-0 rounded-full text-base"
              onClick={() => setFlipped(true)}
            >
              显示释义
            </Button>
          )}
        </>
      ) : (
        <div className="flex min-h-0 flex-1 overflow-y-auto rounded-3xl border border-border p-6">
          <div className="m-auto w-full space-y-6">
            <div className="flex justify-center">
              <AudioButton card={card} accent="uk" className="h-11 px-5 text-sm" />
            </div>
            <div className="space-y-1 text-center">
              {card.zh.length > 0 ? (
                card.zh.slice(0, 3).map((z, i) => (
                  <p key={i} className="text-lg leading-relaxed">
                    {z}
                  </p>
                ))
              ) : (
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {card.senses[0]?.def ?? "听发音，拼出单词"}
                </p>
              )}
              <p className="pt-1 text-xs italic text-muted-foreground">
                {card.pos.join(", ")} · {card.level.toUpperCase()}
              </p>
            </div>
            {spellResult === null ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onSpellCheck();
                }}
                className="space-y-3"
              >
                <Input
                  ref={inputRef}
                  value={spell}
                  onChange={(e) => setSpell(e.target.value)}
                  placeholder="拼出这个单词"
                  autoCapitalize="none"
                  autoCorrect="off"
                  autoComplete="off"
                  spellCheck={false}
                  className="h-13 rounded-full px-5 text-center text-lg"
                />
                <Button
                  type="submit"
                  disabled={!spell.trim()}
                  className="h-13 w-full rounded-full text-base"
                >
                  检查
                </Button>
              </form>
            ) : (
              <div className="space-y-4 text-center">
                <p
                  className={cn(
                    "inline-flex items-center gap-2 text-sm font-medium",
                    spellResult === "ok" ? "text-foreground" : "text-destructive"
                  )}
                >
                  {spellResult === "ok" ? (
                    <>
                      <Check className="size-4" /> 拼写正确
                    </>
                  ) : (
                    <>
                      <X className="size-4" /> 正确拼写
                    </>
                  )}
                </p>
                <p className="text-4xl font-semibold tracking-tight">{card.word}</p>
                {card.phonUk && <p className="text-sm text-muted-foreground">{card.phonUk}</p>}
                <Button className="h-13 w-full rounded-full text-base" onClick={advance}>
                  下一个
                </Button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
