"use client";

import { nanoid } from "nanoid";

const KEY = "oxford-device-id";

/** 本设备唯一 ID（LWW 冲突 tie-break 用），持久化在 localStorage */
export function getDeviceId(): string {
  if (typeof window === "undefined") return "ssr";
  let id = localStorage.getItem(KEY);
  if (!id) {
    id = nanoid();
    localStorage.setItem(KEY, id);
  }
  return id;
}
