"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Card, CardSummary, VocabIndex } from "./types";

interface VocabCtx {
  cards: CardSummary[];
  meta: VocabIndex["meta"] | null;
  loading: boolean;
  error: string | null;
  /** 按单词所属级别懒加载完整词条详情（级别分片在内存中缓存） */
  loadCards: (words: string[]) => Promise<Map<string, Card>>;
  loadCard: (word: string) => Promise<Card | undefined>;
}

const Ctx = createContext<VocabCtx>({
  cards: [],
  meta: null,
  loading: true,
  error: null,
  loadCards: async () => new Map(),
  loadCard: async () => undefined,
});

const levelCache = new Map<string, Promise<Map<string, Card>>>();

function fetchLevel(level: string): Promise<Map<string, Card>> {
  let pending = levelCache.get(level);
  if (!pending) {
    pending = fetch(`/data/vocab/${level}.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<Card[]>;
      })
      .then((cards) => new Map(cards.map((c) => [c.word, c])));
    levelCache.set(level, pending);
    pending.catch(() => levelCache.delete(level));
  }
  return pending;
}

export function VocabProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<VocabIndex | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/data/oxford-vocab-index.json")
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<VocabIndex>;
      })
      .then((d) => alive && setData(d))
      .catch((e) => alive && setError(String(e)));
    return () => {
      alive = false;
    };
  }, []);

  const summaryByWord = useMemo(() => new Map((data?.cards ?? []).map((c) => [c.word, c])), [data]);

  const loadCards = useCallback(
    async (words: string[]): Promise<Map<string, Card>> => {
      const levels = new Set<string>();
      for (const word of words) {
        const summary = summaryByWord.get(word);
        if (summary) levels.add(summary.level);
      }
      const maps = await Promise.all([...levels].map(fetchLevel));
      const out = new Map<string, Card>();
      for (const word of words) {
        for (const map of maps) {
          const card = map.get(word);
          if (card) {
            out.set(word, card);
            break;
          }
        }
      }
      return out;
    },
    [summaryByWord]
  );

  const loadCard = useCallback(
    async (word: string): Promise<Card | undefined> => {
      const summary = summaryByWord.get(word);
      if (!summary) return undefined;
      try {
        const map = await fetchLevel(summary.level);
        return map.get(word);
      } catch {
        return undefined;
      }
    },
    [summaryByWord]
  );

  const value = useMemo<VocabCtx>(() => {
    const cards = data?.cards ?? [];
    return {
      cards,
      meta: data?.meta ?? null,
      loading: !data && !error,
      error,
      loadCards,
      loadCard,
    };
  }, [data, error, loadCards, loadCard]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useVocab = () => useContext(Ctx);
