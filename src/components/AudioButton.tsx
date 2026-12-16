"use client";

import { Volume2 } from "lucide-react";
import { playWord } from "@/lib/audio";
import type { Card } from "@/lib/types";
import { cn } from "@/lib/utils";

export function AudioButton({
  card,
  accent,
  className,
}: {
  card: Card;
  accent: "uk" | "us";
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label={accent === "uk" ? "播放英式发音" : "播放美式发音"}
      onClick={(e) => {
        e.stopPropagation();
        playWord(card, accent);
      }}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-full border border-border px-3 text-xs text-muted-foreground transition-colors active:bg-muted",
        className
      )}
    >
      <span className="font-semibold uppercase tracking-wide">
        {accent === "uk" ? "英" : "美"}
      </span>
      <Volume2 className="size-3.5" />
    </button>
  );
}