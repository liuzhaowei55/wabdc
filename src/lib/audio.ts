import type { Card } from "./types";

let current: HTMLAudioElement | null = null;

function speak(word: string, accent: "uk" | "us") {
  if (typeof window === "undefined" || !window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(word);
  u.lang = accent === "uk" ? "en-GB" : "en-US";
  u.rate = 0.9;
  window.speechSynthesis.speak(u);
}

export function playWord(card: Card, accent: "uk" | "us" = "uk") {
  const url =
    accent === "uk"
      ? (card.audioUk ?? card.audioUs)
      : (card.audioUs ?? card.audioUk);
  if (!url) {
    speak(card.word, accent);
    return;
  }
  current?.pause();
  current = new Audio(url);
  current.play().catch(() => speak(card.word, accent));
}