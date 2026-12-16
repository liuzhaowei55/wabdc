"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Card, VocabData } from "./types";

interface VocabCtx {
  cards: Card[];
  byWord: Map<string, Card>;
  meta: VocabData["meta"] | null;
  loading: boolean;
  error: string | null;
}

const Ctx = createContext<VocabCtx>({
  cards: [],
  byWord: new Map(),
  meta: null,
  loading: true,
  error: null,
});

export function VocabProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<VocabData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/data/oxford-vocab.json")
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((d: VocabData) => alive && setData(d))
      .catch((e) => alive && setError(String(e)));
    return () => {
      alive = false;
    };
  }, []);

  const value = useMemo<VocabCtx>(() => {
    const cards = data?.cards ?? [];
    return {
      cards,
      byWord: new Map(cards.map((c) => [c.word, c])),
      meta: data?.meta ?? null,
      loading: !data && !error,
      error,
    };
  }, [data, error]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useVocab = () => useContext(Ctx);