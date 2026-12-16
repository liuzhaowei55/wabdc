"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, CalendarCheck, TrendingUp } from "lucide-react";
import { useSession } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

const tabs = [
  { href: "/", label: "今日", icon: CalendarCheck },
  { href: "/list", label: "词库", icon: BookOpen },
  { href: "/stats", label: "统计", icon: TrendingUp },
] as const;

export function TabBar() {
  const pathname = usePathname();
  const { data: session } = useSession();
  if (pathname.startsWith("/learn") || !session) return null;
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/90 backdrop-blur pb-safe">
      <div className="mx-auto flex max-w-md items-stretch">
        {tabs.map(({ href, label, icon: Icon }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "flex flex-1 flex-col items-center gap-0.5 py-2.5 text-[11px] font-medium transition-colors",
                active ? "text-foreground" : "text-muted-foreground/60"
              )}
            >
              <Icon className="size-5" strokeWidth={active ? 2.2 : 1.6} />
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
