"use client";

import { useEffect, useState } from "react";

/** 挂载后才为 true；用于把 new Date() 等不稳定值推迟到客户端计算 */
export function useMounted() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted;
}
