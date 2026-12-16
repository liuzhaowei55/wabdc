"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useSession } from "@/lib/auth-client";
import { syncBootstrap } from "@/lib/sync";

/** 登录门禁：未登录跳转 /auth；登录后引导数据同步 */
export function AuthGuard({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { data: session, isPending } = useSession();
  const bootstrapped = useRef(false);
  const isAuthPage = pathname === "/auth";

  useEffect(() => {
    if (isPending) return;
    if (!session && !isAuthPage) {
      router.replace("/auth");
      return;
    }
    if (session && !bootstrapped.current) {
      bootstrapped.current = true;
      void syncBootstrap(session.user.id);
    }
  }, [session, isPending, isAuthPage, router]);

  if (isAuthPage) return <>{children}</>;
  if (isPending || !session) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-sm text-muted-foreground">
        加载中…
      </div>
    );
  }
  return <>{children}</>;
}
