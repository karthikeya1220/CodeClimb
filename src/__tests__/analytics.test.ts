import { computeLeetCodeProgress } from '@/analytics/engine';
import { loadProgressSnapshots, recordProgressSnapshot } from '@/analytics/snapshots';
import type { LeetCodeSnapshot } from '@/platforms/leetcode/types';
import { createFakeDb } from './helpers/fake-db';

const NOW_ISO = '2026-12-30T12:00:00.000Z';
const NOW_MS = Date.parse(NOW_ISO);

const makeLcSnapshot = (): LeetCodeSnapshot => ({
  usernameKey: 'alice_lc',
  username: 'alice_lc',
  profileRanking: 40000,
  solved: { total: 50, easy: 25, medium: 20, hard: 5 },
  contest: { rating: 1750, globalRanking: 9000, attendedContestsCount: 6 },
  recentAccepted: [
    {
      id: '1',
      title: 'Two Sum',
      titleSlug: 'two-sum',
      submittedAt: '2026-12-30T09:00:00.000Z',
    },
    // Duplicate slug on same day must not double-count uniqueSolved.
    {
      id: '2',
      title: 'Two Sum',
      titleSlug: 'two-sum',
      submittedAt: '2026-12-30T09:15:00.000Z',
    },
    {
      id: '3',
      title: 'Valid Parentheses',
      titleSlug: 'valid-parentheses',
      submittedAt: '2026-12-29T09:00:00.000Z',
    },
    {
      id: '4',
      title: 'LRU Cache',
      titleSlug: 'lru-cache',
      submittedAt: '2026-12-28T09:00:00.000Z',
    },
    {
      id: '5',
      title: 'Bad Timestamp',
      titleSlug: 'bad-ts',
      submittedAt: 'not-a-date',
    },
  ],
  profileFetchedAt: NOW_ISO,
  lastSyncedAt: NOW_ISO,
});

describe('LeetCode progress analytics engine', () => {
  it('handles empty data cleanly without coercing missing activity to zero', () => {
    const res = computeLeetCodeProgress({ leetcode: null, nowMs: NOW_MS });

    expect(res.difficulty).toBeNull();
    expect(res.contest).toBeNull();
    expect(res.profileRanking).toBeNull();
    expect(res.activity.hasSubmissionData).toBe(false);
    expect(res.activity.weeklyUniqueSolved).toBeNull();
    expect(res.activity.currentStreakDays).toBeNull();
    expect(res.activity.longestStreakDays).toBeNull();
    expect(res.limitations).toEqual([]);
  });

  it('deduplicates daily solved slugs, computes streaks, ignores bad timestamps, and documents limitations', () => {
    const res = computeLeetCodeProgress({ leetcode: makeLcSnapshot(), nowMs: NOW_MS });

    expect(res.difficulty).toEqual({ total: 50, easy: 25, medium: 20, hard: 5 });
    expect(res.contest).toEqual({ rating: 1750, globalRanking: 9000, attendedContestsCount: 6 });
    expect(res.activity.hasSubmissionData).toBe(true);
    expect(res.activity.weeklyUniqueSolved).toBe(3);
    expect(res.activity.activeDaysLast14).toBe(3);
    expect(res.activity.currentStreakDays).toBe(3);
    expect(res.activity.longestStreakDays).toBe(3);
    expect(res.activity.dailySeries).toHaveLength(14);
    expect(res.limitations.length).toBeGreaterThan(0);
  });
});

describe('historical progress snapshots', () => {
  it('deduplicates snapshots per (user, platform, local day) and isolates users', async () => {
    const db = createFakeDb();
    await recordProgressSnapshot(
      db,
      'user-1',
      'leetcode',
      { totalSolved: 10, rating: 1600, contests: 4, easy: 5, medium: 4, hard: 1 },
      Date.parse('2026-12-30T08:00:00.000Z'),
    );
    await recordProgressSnapshot(
      db,
      'user-1',
      'leetcode',
      { totalSolved: 12, rating: 1620, contests: 4, easy: 6, medium: 5, hard: 1 },
      Date.parse('2026-12-30T11:00:00.000Z'),
    );
    await recordProgressSnapshot(
      db,
      'user-2',
      'leetcode',
      { totalSolved: 99, rating: 2100, contests: 40, easy: 40, medium: 45, hard: 14 },
      Date.parse('2026-12-30T11:00:00.000Z'),
    );

    const user1Snaps = await loadProgressSnapshots(db, 'user-1', 'leetcode');
    expect(user1Snaps).toHaveLength(1);
    expect(user1Snaps[0].payload.totalSolved).toBe(12);
    expect(user1Snaps[0].payload.rating).toBe(1620);
  });
});
