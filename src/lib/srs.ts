import type { Review } from "./db";

const DAY = 86400000;

/** SM-2 简化版。quality: 1=不认识 3=模糊 5=认识 */
export function schedule(
  prev: Review | undefined,
  word: string,
  quality: 1 | 3 | 5,
  now = Date.now()
): Review {
  const r: Review = prev ?? {
    word,
    ease: 2.5,
    interval: 0,
    due: now,
    reps: 0,
    lapses: 0,
    last: now,
    device: "",
  };

  if (quality === 1) {
    return {
      ...r,
      ease: Math.max(1.3, r.ease - 0.2),
      interval: 0,
      reps: 0,
      lapses: r.lapses + 1,
      due: now, // 本会话内重排
      last: now,
    };
  }

  const ease = Math.max(1.3, r.ease + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)));
  let interval: number;
  if (r.reps === 0) interval = quality === 5 ? 1 : 1;
  else if (r.reps === 1) interval = quality === 5 ? 6 : 3;
  else interval = Math.round(r.interval * (quality === 5 ? ease : ease * 0.7));
  interval = Math.max(1, interval);

  return {
    ...r,
    ease,
    interval,
    reps: r.reps + 1,
    due: now + interval * DAY,
    last: now,
  };
}

/** 掌握判定：间隔 ≥ 21 天 */
export const isMastered = (r: Review) => r.interval >= 21;

/** LWW 收敛规则（客户端与服务端一致）：last 新者胜，同时间戳比 deviceId */
export function isNewer(a: Review, b: Review): boolean {
  if (a.last !== b.last) return a.last > b.last;
  return (a.device ?? "") > (b.device ?? "");
}
