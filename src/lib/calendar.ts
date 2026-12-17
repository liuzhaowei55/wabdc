/** 日历页纯函数：月网格、日期键、月度汇总（不依赖浏览器 API，便于测试） */

export interface DayCount {
  reviewed: number;
  learned: number;
}

export interface CalendarCell {
  date: string; // YYYY-MM-DD
  day: number;
  studied: boolean;
  reviewed: number;
  learned: number;
  isToday: boolean;
  isFuture: boolean;
}

export interface MonthView {
  year: number;
  month: number; // 0-11
}

export function dateKey(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function formatTodayKey(d: Date): string {
  return dateKey(d.getFullYear(), d.getMonth(), d.getDate());
}

export function shiftMonth(view: MonthView, delta: number): MonthView {
  const d = new Date(view.year, view.month + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() };
}

export function canGoNext(view: MonthView, today: Date): boolean {
  const cur = view.year * 12 + view.month;
  const now = today.getFullYear() * 12 + today.getMonth();
  return cur < now;
}

/** 生成某月的日历格（周一为每周第一天），前导/尾部空位用 null 填充为整周 */
export function buildMonthCells(
  year: number,
  month: number,
  today: Date,
  dayMap: Map<string, DayCount>
): (CalendarCell | null)[] {
  const todayStr = formatTodayKey(today);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  // getDay(): 0=周日 … 6=周六；转成周一=0
  const offset = (new Date(year, month, 1).getDay() + 6) % 7;
  const cells: (CalendarCell | null)[] = Array.from({ length: offset }, () => null);
  for (let day = 1; day <= daysInMonth; day++) {
    const date = dateKey(year, month, day);
    const count = dayMap.get(date);
    cells.push({
      date,
      day,
      studied: (count?.reviewed ?? 0) > 0,
      reviewed: count?.reviewed ?? 0,
      learned: count?.learned ?? 0,
      isToday: date === todayStr,
      isFuture: date > todayStr,
    });
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export interface MonthSummary {
  studiedDays: number;
  totalReviewed: number;
  totalNew: number;
}

export function monthSummary(
  year: number,
  month: number,
  dayMap: Map<string, DayCount>
): MonthSummary {
  const prefix = `${year}-${String(month + 1).padStart(2, "0")}-`;
  let studiedDays = 0;
  let totalReviewed = 0;
  let totalNew = 0;
  for (const [date, c] of dayMap) {
    if (!date.startsWith(prefix)) continue;
    if (c.reviewed > 0) studiedDays++;
    totalReviewed += c.reviewed;
    totalNew += c.learned;
  }
  return { studiedDays, totalReviewed, totalNew };
}

/** 「12月17日 星期四」 */
export function formatDateLabel(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  if (!y || !m || !d) return date;
  return new Date(y, m - 1, d).toLocaleDateString("zh-CN", {
    month: "long",
    day: "numeric",
    weekday: "long",
  });
}
