"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

// 学习页全屏出血（自带内边距），其余页面保留外壳 padding。
// 不用 :has([data-learn]) 判断：Next 16 即时导航会把访问过的 segment 以
// display:none 留在 DOM（React Activity），:has 会持续误命中。
export function MainShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const fullBleed = pathname.startsWith("/learn");
  return (
    <main className={cn("mx-auto w-full max-w-md flex-1", fullBleed ? "p-0" : "px-5 pb-28 pt-8")}>
      {children}
    </main>
  );
}
