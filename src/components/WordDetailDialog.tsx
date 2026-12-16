"use client";

import type { ReactNode } from "react";
import { WordDetail } from "@/components/WordDetail";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Card } from "@/lib/types";

/** 词条详情弹窗：「今日已背」与词库页共用 */
export function WordDetailDialog({
  card,
  onClose,
  titleClassName = "text-2xl",
  children,
}: {
  card: Card | null;
  onClose: () => void;
  titleClassName?: string;
  children?: ReactNode;
}) {
  return (
    <Dialog open={card !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className={titleClassName}>{card?.word}</DialogTitle>
          <DialogDescription className="sr-only">单词详情</DialogDescription>
        </DialogHeader>
        {card && <WordDetail card={card} />}
        {card && children}
      </DialogContent>
    </Dialog>
  );
}
