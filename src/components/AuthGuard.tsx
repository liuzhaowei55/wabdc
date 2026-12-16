"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { signOut, useSession } from "@/lib/auth-client";
import { confirmAccountSwitch, syncBootstrap } from "@/lib/sync";

/**
 * local-first：不做登录门禁。
 * 有会话时后台引导同步；检测到账号切换时弹窗确认清本地。
 */
export function AuthGuard({ children }: { children: ReactNode }) {
  const { data: session } = useSession();
  const bootstrapped = useRef<string | null>(null);
  const [switchUser, setSwitchUser] = useState<string | null>(null);
  const uid = session?.user?.id;

  useEffect(() => {
    if (!uid || bootstrapped.current === uid) return;
    bootstrapped.current = uid;
    void syncBootstrap(uid).then((r) => {
      if (r === "switched") setSwitchUser(uid);
    });
  }, [uid]);

  return (
    <>
      {children}
      <Dialog
        open={switchUser !== null}
        onOpenChange={(open) => {
          if (!open && switchUser) {
            void signOut();
            setSwitchUser(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>切换账号？</DialogTitle>
            <DialogDescription>
              本机当前保存的是另一个账号的学习进度。继续将清空本机缓存，并从新账号的云端恢复；取消则退出登录、保留本机数据。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              className="rounded-full"
              onClick={() => {
                void signOut();
                setSwitchUser(null);
              }}
            >
              取消并退出
            </Button>
            <Button
              className="rounded-full"
              onClick={() => {
                if (switchUser) void confirmAccountSwitch(switchUser);
                setSwitchUser(null);
              }}
            >
              清空并恢复
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
