export interface Sense {
  pos: string;
  def: string;
  x?: string;
}

export interface Card {
  word: string;
  level: string; // a1..c1
  list: "3000" | "5000";
  pos: string[];
  phonUk?: string;
  phonUs?: string;
  audioUk?: string;
  audioUs?: string;
  senses: Sense[];
  zh: string[];
}

export interface CardSummary {
  word: string;
  level: string;
  list: "3000" | "5000";
  phonUk?: string;
  zh: string[];
}

export interface VocabData {
  meta: {
    source: string;
    generatedAt: string;
    words: number;
    zhCoverage: number;
    detailFailed: number;
  };
  cards: Card[];
}

export interface VocabIndex {
  meta: VocabData["meta"];
  cards: CardSummary[];
}

export const LEVELS = ["a1", "a2", "b1", "b2", "c1"] as const;
export const levelRank = (l: string) => LEVELS.indexOf(l as (typeof LEVELS)[number]);
