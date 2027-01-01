import { toLocalDateKey } from '@/analytics/engine';
import type { UpsolveItem } from '@/db/upsolve';

export interface ForecastDay {
  dateKey: string;
  count: number;
}

export interface ReviewForecast {
  /** Active (not done) items, regardless of due date. */
  activeCount: number;
  /** Active items whose due date is before today. */
  overdueCount: number;
  /** Active items due today or overdue (what the tab badge counts). */
  dueNowCount: number;
  /** Active items due on or before the end of the next 7 days (incl. overdue). */
  dueThisWeekCount: number;
  /** Seven entries starting today; each counts active items due on that day. */
  days: ForecastDay[];
  /** Ease-factor distribution of active items. */
  ease: { low: number; steady: number; high: number };
  averageEase: number | null;
}

/**
 * Builds a retention forecast from the local SM-2 queue. Pure: pass `nowMs`
 * in tests. Done items are ignored.
 */
export function buildReviewForecast(items: UpsolveItem[], nowMs = Date.now()): ReviewForecast {
  const base = new Date(nowMs);
  const days: ForecastDay[] = [];
  for (let offset = 0; offset < 7; offset += 1) {
    const date = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset, 12);
    days.push({ dateKey: toLocalDateKey(date.getTime()), count: 0 });
  }
  const todayKey = days[0].dateKey;
  const weekEndKey = days[days.length - 1].dateKey;
  const dayIndex = new Map(days.map((day, index) => [day.dateKey, index]));

  let activeCount = 0;
  let overdueCount = 0;
  let dueNowCount = 0;
  let dueThisWeekCount = 0;
  let easeSum = 0;
  const ease = { low: 0, steady: 0, high: 0 };

  for (const item of items) {
    if (item.done) continue;
    activeCount += 1;
    easeSum += item.easeFactor;
    if (item.easeFactor < 2.0) ease.low += 1;
    else if (item.easeFactor < 2.5) ease.steady += 1;
    else ease.high += 1;

    if (item.dueDate < todayKey) overdueCount += 1;
    if (item.dueDate <= todayKey) dueNowCount += 1;
    if (item.dueDate <= weekEndKey) dueThisWeekCount += 1;

    const index = dayIndex.get(item.dueDate);
    if (index !== undefined) {
      days[index].count += 1;
    }
  }

  return {
    activeCount,
    overdueCount,
    dueNowCount,
    dueThisWeekCount,
    days,
    ease,
    averageEase: activeCount > 0 ? Math.round((easeSum / activeCount) * 100) / 100 : null,
  };
}
