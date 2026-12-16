"use client";

import { AudioButton } from "@/components/AudioButton";
import { Badge } from "@/components/ui/badge";
import type { Card } from "@/lib/types";

/** 单词详情内容：词库弹窗与闪卡背面共用 */
export function WordDetail({ card }: { card: Card }) {
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <Badge variant="secondary" className="uppercase">
            {card.level}
          </Badge>
          <Badge variant="outline">
            {card.list === "3000" ? "Oxford 3000" : "Oxford 5000"}
          </Badge>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {card.phonUk && (
            <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <AudioButton card={card} accent="uk" />
              {card.phonUk}
            </span>
          )}
          {card.phonUs && (
            <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <AudioButton card={card} accent="us" />
              {card.phonUs}
            </span>
          )}
        </div>
      </div>

      {card.zh.length > 0 && (
        <div className="space-y-1">
          {card.zh.map((z, i) => (
            <p key={i} className="text-[15px] leading-relaxed">
              {z}
            </p>
          ))}
        </div>
      )}

      {card.senses.length > 0 && (
        <div className="space-y-3 border-t border-border pt-4">
          {card.senses.map((s, i) => (
            <div key={i} className="space-y-1">
              <p className="text-sm leading-relaxed">
                <span className="mr-1.5 italic text-muted-foreground">
                  {s.pos}
                </span>
                {s.def}
              </p>
              {s.x && (
                <p className="text-sm italic leading-relaxed text-muted-foreground">
                  “{s.x}”
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}