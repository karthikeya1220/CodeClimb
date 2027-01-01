import { toLocalDateKey } from '@/analytics/engine';
import type { UpsolveItem } from '@/db/upsolve';
import { buildReviewForecast } from '@/utils/review-forecast';

function makeItem(overrides: Partial<UpsolveItem>): UpsolveItem {
  return {
    id: 1,
    userId: 'user-1',
    title: 'Problem',
    difficulty: 'medium',
    note: null,
    topic: null,
    dueDate: '2026-12-31',
    easeFactor: 2.5,
    intervalDays: 1,
    repetitions: 0,
    lastReviewedAt: null,
    done: false,
    createdAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('review retention forecast', () => {
  const nowMs = new Date(2026, 11, 31, 12, 0, 0).getTime();
  const dayKey = (offset: number) =>
    toLocalDateKey(new Date(2026, 11, 31 + offset, 12, 0, 0).getTime());

  it('counts due load, seven-day buckets, and ease distribution', () => {
    const items = [
      makeItem({ id: 1, dueDate: dayKey(-1), easeFactor: 1.8 }), // overdue, hard
      makeItem({ id: 2, dueDate: dayKey(0), easeFactor: 2.3 }), // today, steady
      makeItem({ id: 3, dueDate: dayKey(0), easeFactor: 2.5 }), // today, easy
      makeItem({ id: 4, dueDate: dayKey(2), easeFactor: 2.7 }), // this week, easy
      makeItem({ id: 5, dueDate: dayKey(6), easeFactor: 2.4 }), // day 7 of window
      makeItem({ id: 6, dueDate: dayKey(7), easeFactor: 2.5 }), // beyond window
      makeItem({ id: 7, dueDate: dayKey(0), done: true, easeFactor: 1.3 }), // ignored
    ];

    const forecast = buildReviewForecast(items, nowMs);

    expect(forecast.activeCount).toBe(6);
    expect(forecast.overdueCount).toBe(1);
    expect(forecast.dueNowCount).toBe(3); // overdue + 2 today
    expect(forecast.dueThisWeekCount).toBe(5); // overdue + today + day2 + day6
    expect(forecast.days).toHaveLength(7);
    expect(forecast.days[0].count).toBe(2);
    expect(forecast.days[2].count).toBe(1);
    expect(forecast.days[6].count).toBe(1);
    expect(forecast.days.reduce((sum, day) => sum + day.count, 0)).toBe(4);
    expect(forecast.ease).toEqual({ low: 1, steady: 2, high: 3 });
    expect(forecast.averageEase).toBeCloseTo((1.8 + 2.3 + 2.5 + 2.7 + 2.4 + 2.5) / 6, 2);
  });

  it('returns an empty forecast when nothing is queued', () => {
    const forecast = buildReviewForecast([], nowMs);
    expect(forecast.activeCount).toBe(0);
    expect(forecast.dueNowCount).toBe(0);
    expect(forecast.dueThisWeekCount).toBe(0);
    expect(forecast.averageEase).toBeNull();
    expect(forecast.days.every((day) => day.count === 0)).toBe(true);
  });
});
