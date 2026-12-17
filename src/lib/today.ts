"use client";

import { useCallback, useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { formatDateLabel, formatTodayKey } from "./calendar";
import { db, getDailyNew, setDailyNew, todayKey, type StudyLog } from "./db";

/** 今日学习日志（studyLog 事件流），首页与「今日已背」页共用 */
export function useTodayLogs(): StudyLog[] | undefined {
  return useLiveQuery(() => db.studyLog.where("date").equals(todayKey()).toArray(), [], undefined);
}

/** 每日新词数设置（本地 kv），返回 [当前值, 更新] */
export function useDailyNew() {
  const [dailyNew, setDailyNewState] = useState(20);
  useEffect(() => {
    getDailyNew().then(setDailyNewState);
  }, []);
  const update = useCallback((n: number) => {
    setDailyNewState(n);
    void setDailyNew(n);
  }, []);
  return [dailyNew, update] as const;
}

/** 按词去重：保留每个词最新的一条，整体按时间倒序 */
export function latestPerWord(logs: StudyLog[]): StudyLog[] {
  const map = new Map<string, StudyLog>();
  for (const l of logs) {
    const cur = map.get(l.word);
    if (!cur || l.ts > cur.ts) map.set(l.word, l);
  }
  return [...map.values()].sort((a, b) => b.ts - a.ts);
}

/** 页头日期：12月16日星期三 */
export function formatTodayLabel(d = new Date()): string {
  return formatDateLabel(formatTodayKey(d));
}
