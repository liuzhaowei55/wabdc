"use client";

import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Search } from "lucide-react";
import { WordDetail } from "@/components/WordDetail";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { db } from "@/lib/db";
import { isMastered } from "@/lib/srs";
import { LEVELS, type Card } from "@/lib/types";
import { useVocab } from "@/lib/vocab";
import { cn } from "@/lib/utils";

const PAGE = 60;

export default function ListPage() {
  const { cards, loading } = useVocab();
  const [q, setQ] = useState("");
  const [level, setLevel] = useState<string>("all");
  const [limit, setLimit] = useState(PAGE);
  const [selected, setSelected] = useState<Card | null>(null);

  const reviews = useLiveQuery(() => db.reviews.toArray(), [], []);
  const reviewMap = useMemo(
    () => new Map(reviews.map((r) => [r.word, r])),
    [reviews]
  );

  const filtered = useMemo(() => {
    const kw = q.trim().toLowerCase();
    return cards.filter((c) => {
      if (level !== "all" && c.level !== level) return false;
      if (!kw) return true;
      return (
        c.word.toLowerCase().includes(kw) ||
        c.zh.some((z) => z.toLowerCase().includes(kw))
      );
    });
  }, [cards, q, level]);

  const visible = filtered.slice(0, limit);

  return (
    <div className="space-y-5">
      <header>
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">
          Oxford 3000 · 5000
        </p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight">词库</h1>
      </header>

      <div className="relative">
        <Search className="absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setLimit(PAGE);
          }}
          placeholder="搜索单词或中文释义"
          className="h-12 rounded-full pl-11 text-base"
        />
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {["all", ...LEVELS].map((l) => (
          <button
            key={l}
            type="button"
            onClick={() => {
              setLevel(l);
              setLimit(PAGE);
            }}
            className={cn(
              "shrink-0 rounded-full border px-4 py-1.5 text-xs font-medium uppercase transition-colors",
              level === l
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border text-muted-foreground"
            )}
          >
            {l === "all" ? "全部" : l}
          </button>
        ))}
      </div>

      <p className="text-xs text-muted-foreground">
        {loading ? "加载中…" : `${filtered.length} 个词条`}
      </p>

      <div className="border-t border-border">
        {visible.map((c) => {
          const r = reviewMap.get(c.word);
          return (
            <button
              key={c.word}
              type="button"
              onClick={() => setSelected(c)}
              className="flex w-full items-center gap-3 border-b border-border py-3.5 text-left"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2">
                  <span className="text-[17px] font-medium">{c.word}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {c.phonUk}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-sm text-muted-foreground">
                  {c.zh[0] ?? c.senses[0]?.def ?? ""}
                </p>
              </div>
              {r && (
                <span
                  className={cn(
                    "size-1.5 shrink-0 rounded-full",
                    isMastered(r) ? "bg-foreground" : "bg-muted-foreground/40"
                  )}
                  aria-label={isMastered(r) ? "已掌握" : "学习中"}
                />
              )}
              <Badge
                variant="secondary"
                className="shrink-0 uppercase tabular-nums"
              >
                {c.level}
              </Badge>
            </button>
          );
        })}
      </div>

      {visible.length < filtered.length && (
        <button
          type="button"
          onClick={() => setLimit((n) => n + PAGE)}
          className="flex h-12 w-full items-center justify-center rounded-full border border-border text-sm font-medium"
        >
          加载更多（剩余 {filtered.length - visible.length}）
        </button>
      )}

      <Dialog
        open={selected !== null}
        onOpenChange={(open) => !open && setSelected(null)}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-3xl font-semibold tracking-tight">
              {selected?.word}
            </DialogTitle>
          </DialogHeader>
          {selected && <WordDetail card={selected} />}
          {selected && (
            <p className="border-t border-border pt-3 text-xs text-muted-foreground">
              {(() => {
                const r = reviewMap.get(selected.word);
                if (!r) return "未学习";
                if (isMastered(r)) return "已掌握";
                return `学习中 · 下次复习 ${new Date(r.due).toLocaleDateString("zh-CN")}`;
              })()}
            </p>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}