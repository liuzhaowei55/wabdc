"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { signIn, signUp, useSession } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

export default function AuthPage() {
  const router = useRouter();
  const { data: session } = useSession();
  const [tab, setTab] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (session) router.replace("/");
  }, [session, router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res =
        tab === "login"
          ? await signIn.email({ email, password })
          : await signUp.email({
              email,
              password,
              name: name.trim() || email.split("@")[0],
            });
      if (res.error) {
        setError(res.error.message ?? "操作失败，请重试");
      } else {
        router.replace("/");
      }
    } catch {
      setError("网络错误，请重试");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-[75vh] flex-col justify-center gap-8">
      <header>
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">
          Oxford 3000 · 5000
        </p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight">牛津背单词</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          登录后学习进度自动云端同步，多设备不丢失。
        </p>
      </header>

      <div className="flex rounded-full border border-border p-0.5 text-sm font-medium">
        {(
          [
            ["login", "登录"],
            ["register", "注册"],
          ] as const
        ).map(([t, label]) => (
          <button
            key={t}
            type="button"
            onClick={() => {
              setTab(t);
              setError(null);
            }}
            className={cn(
              "flex-1 rounded-full py-2 transition-colors",
              tab === t ? "bg-primary text-primary-foreground" : "text-muted-foreground"
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <form onSubmit={submit} className="space-y-3">
        {tab === "register" && (
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="昵称（可选）"
            className="h-13 rounded-full px-5 text-base"
            autoComplete="nickname"
          />
        )}
        <Input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="邮箱"
          className="h-13 rounded-full px-5 text-base"
          autoComplete="email"
        />
        <Input
          type="password"
          required
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="密码（至少 8 位）"
          className="h-13 rounded-full px-5 text-base"
          autoComplete={tab === "login" ? "current-password" : "new-password"}
        />
        {error && <p className="px-2 text-sm text-destructive">{error}</p>}
        <Button type="submit" disabled={busy} className="h-13 w-full rounded-full text-base">
          {busy ? "请稍候…" : tab === "login" ? "登录" : "注册并开始"}
        </Button>
      </form>

      <div className="space-y-3 text-center">
        <Link
          href="/"
          className="inline-flex h-12 items-center rounded-full border border-border px-8 text-sm font-medium"
        >
          先不登录，本地使用
        </Link>
        <p className="text-xs leading-relaxed text-muted-foreground/70">
          离线也能背单词，进度存本机；登录后自动同步。未配置管理员邮箱时，首个注册账号即管理员。
        </p>
      </div>
    </div>
  );
}
