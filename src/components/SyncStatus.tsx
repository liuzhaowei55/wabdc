"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { Cloud, CloudOff, RefreshCw } from "lucide-react";
import { db } from "@/lib/db";
import { useSession } from "@/lib/auth-client";
import { useMounted } from "@/lib/useMounted";

/** 同步状态指示：游客 / 离线 / 待同步 / 已同步 */
export function SyncStatus() {
  const mounted = useMounted();
  const { data: session } = useSession();
  const pending = useLiveQuery(() => db.outbox.count(), [], 0);
  const lastSync = useLiveQuery(() => db.kv.get("lastSyncAt"), [], undefined);
  const [online, setOnline] = useState(true);

  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  if (!mounted) return null;

  const cls =
    "flex items-center justify-between gap-3 rounded-3xl border border-border px-5 py-3.5 text-sm";

  if (!session) {
    return (
      <div className={cls}>
        <span className="inline-flex items-center gap-2 text-muted-foreground">
          <CloudOff className="size-4" />
          游客模式 · 进度仅存本机
        </span>
        <Link
          href="/auth"
          className="shrink-0 rounded-full border border-border px-4 py-1.5 text-xs font-medium"
        >
          登录同步
        </Link>
      </div>
    );
  }

  if (!online) {
    return (
      <div className={cls}>
        <span className="inline-flex items-center gap-2 text-muted-foreground">
          <CloudOff className="size-4" />
          离线 · 进度已存本机，联网自动同步
        </span>
        {pending > 0 && (
          <span className="text-xs tabular-nums text-muted-foreground">{pending} 条待传</span>
        )}
      </div>
    );
  }

  if (pending > 0) {
    return (
      <div className={cls}>
        <span className="inline-flex items-center gap-2 text-muted-foreground">
          <RefreshCw className="size-4 animate-spin" />
          同步中 · {pending} 条待传
        </span>
      </div>
    );
  }

  const t =
    typeof lastSync?.value === "number"
      ? new Date(lastSync.value).toLocaleTimeString("zh-CN", {
          hour: "2-digit",
          minute: "2-digit",
        })
      : null;
  return (
    <div className={cls}>
      <span className="inline-flex items-center gap-2 text-muted-foreground">
        <Cloud className="size-4" />
        已同步到云端{t ? ` · ${t}` : ""}
      </span>
    </div>
  );
}
