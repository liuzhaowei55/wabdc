import type { Card } from "./types";
import { db } from "./db";

// 发音三级缓存：内存 objectURL → IndexedDB Blob → 同源代理 fetch。
// 牛津直链无 CORS 头，故经 /api/audio 同源代理取字节；缓存后离线可播。
const MAX_ENTRIES = 400;

let current: HTMLAudioElement | null = null;
const objectUrls = new Map<string, string>();
const inflight = new Map<string, Promise<Blob | null>>();

function speak(word: string, accent: "uk" | "us") {
  if (typeof window === "undefined" || !window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(word);
  u.lang = accent === "uk" ? "en-GB" : "en-US";
  u.rate = 0.9;
  window.speechSynthesis.speak(u);
}

function start(src: string, card: Card, accent: "uk" | "us") {
  current?.pause();
  current = new Audio(src);
  current.play().catch(() => speak(card.word, accent));
}

function objectUrl(url: string, blob: Blob): string {
  let ou = objectUrls.get(url);
  if (!ou) {
    ou = URL.createObjectURL(blob);
    objectUrls.set(url, ou);
  }
  return ou;
}

/** LRU 收敛：超出上限删最旧，并 revoke 对应 objectURL */
async function trim() {
  const count = await db.audio.count();
  if (count <= MAX_ENTRIES) return;
  const oldest = await db.audio
    .orderBy("ts")
    .limit(count - MAX_ENTRIES)
    .toArray();
  for (const row of oldest) {
    const ou = objectUrls.get(row.url);
    if (ou) {
      URL.revokeObjectURL(ou);
      objectUrls.delete(row.url);
    }
  }
  await db.audio.bulkDelete(oldest.map((r) => r.url));
}

async function loadBlob(url: string): Promise<Blob | null> {
  const hit = await db.audio.get(url);
  if (hit) {
    void db.audio.update(url, { ts: Date.now() });
    return hit.blob;
  }
  const pending = inflight.get(url);
  if (pending) return pending;
  const task = (async () => {
    try {
      const res = await fetch(`/api/audio?url=${encodeURIComponent(url)}`);
      if (!res.ok) return null;
      const blob = await res.blob();
      await db.audio.put({ url, blob, ts: Date.now() });
      void trim();
      return blob;
    } catch {
      return null;
    } finally {
      inflight.delete(url);
    }
  })();
  inflight.set(url, task);
  return task;
}

export function playWord(card: Card, accent: "uk" | "us" = "uk") {
  const url = accent === "uk" ? (card.audioUk ?? card.audioUs) : (card.audioUs ?? card.audioUk);
  if (!url) {
    speak(card.word, accent);
    return;
  }
  const cached = objectUrls.get(url);
  if (cached) {
    start(cached, card, accent);
    return;
  }
  void loadBlob(url).then((blob) => {
    if (blob) start(objectUrl(url, blob), card, accent);
    else speak(card.word, accent);
  });
}
