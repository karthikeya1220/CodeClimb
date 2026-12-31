import { evaluateRoadmapProgress, PATTERN_ROADMAP } from '@/data/roadmap';
import { computeSm2, DEFAULT_SM2_STATE, previewIntervalLabel } from '@/utils/sm2';
import { evaluateStreakProtection } from '@/utils/streak';

describe('SM-2 spaced repetition', () => {
  const baseMs = Date.UTC(2026, 11, 1, 12, 0, 0);

  it('progresses intervals for Good (4) reviews', () => {
    const first = computeSm2(DEFAULT_SM2_STATE, 4, baseMs);
    expect(first.repetitions).toBe(1);
    expect(first.intervalDays).toBe(1);

    const second = computeSm2(first, 4, baseMs);
    expect(second.repetitions).toBe(2);
    expect(second.intervalDays).toBe(6);

    const third = computeSm2(second, 4, baseMs);
    expect(third.repetitions).toBe(3);
    expect(third.intervalDays).toBeGreaterThan(6);
  });

  it('resets repetitions and interval on Again (0) while clamping ease factor at 1.3', () => {
    const res = computeSm2({ easeFactor: 1.35, intervalDays: 14, repetitions: 4 }, 0, baseMs);
    expect(res.repetitions).toBe(0);
    expect(res.intervalDays).toBe(1);
    expect(res.easeFactor).toBe(1.3);
  });

  it('boosts interval on Easy (5) and formats preview labels', () => {
    expect(previewIntervalLabel(DEFAULT_SM2_STATE, 5)).toBe('4d');
    expect(previewIntervalLabel({ easeFactor: 2.5, intervalDays: 30, repetitions: 4 }, 4)).toBe(
      '2.5mo',
    );
  });
});

describe('Streak protection & rest days', () => {
  it('earns 1 freeze credit per 7 active days (max 3) and protects a missed day', () => {
    const nowMs = Date.UTC(2026, 11, 10, 12, 0, 0);
    const key = (offset: number) => {
      const d = new Date(nowMs - offset * 86_400_000);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };

    // Active days: 0, 1, 3, 4, 5, 6, 7, 8 (8 active days -> 1 freeze credit, gap on offset 2)
    const active = new Set([0, 1, 3, 4, 5, 6, 7, 8].map(key));
    const summary = evaluateStreakProtection(active, null, 10, nowMs);

    expect(summary.usedFreezes).toBe(1);
    expect(summary.availableFreezes).toBe(0);
    expect(summary.protectedDates.has(key(2))).toBe(true);
    expect(summary.protectedStreak).toBe(8);
  });

  it('skips scheduled weekly rest day without consuming a freeze credit', () => {
    // 2026-12-10 is Thursday (4); offset 1 is Wednesday (3)
    const nowMs = new Date(2026, 11, 10, 12, 0, 0).getTime();
    const key = (offset: number) => {
      const d = new Date(nowMs - offset * 86_400_000);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };

    const active = new Set([key(0), key(2)]);
    const summary = evaluateStreakProtection(active, 3, 5, nowMs);

    expect(summary.restDates.has(key(1))).toBe(true);
    expect(summary.usedFreezes).toBe(0);
    expect(summary.protectedStreak).toBe(2);
  });
});

describe('Offline pattern roadmap', () => {
  it('matches synced accepted slugs and titles case-insensitively', () => {
    const progress = evaluateRoadmapProgress(['valid-palindrome'], ['3Sum']);
    const twoPointers = progress.find((p) => p.pattern.id === 'two-pointers');

    expect(PATTERN_ROADMAP.length).toBeGreaterThanOrEqual(5);
    expect(twoPointers?.solvedCount).toBe(2);
    expect(twoPointers?.nextProblem?.slug).toBe('two-sum-ii-input-array-is-sorted');
  });
});
