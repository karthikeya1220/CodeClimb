import type { ContestItem } from '@/platforms/contests/types';
import type { LeetCodeSnapshot } from '@/platforms/leetcode/types';
import { buildDailyRecommendations } from '@/recommendations/engine';

const NOW_ISO = '2026-12-30T12:00:00.000Z';
const NOW_MS = Date.parse(NOW_ISO);

function makeLcSnapshot(overrides: Partial<LeetCodeSnapshot> = {}): LeetCodeSnapshot {
  return {
    usernameKey: 'alice_lc',
    username: 'alice_lc',
    profileRanking: 50000,
    solved: { total: 100, easy: 75, medium: 20, hard: 5 },
    contest: { rating: 1700, globalRanking: 10000, attendedContestsCount: 8 },
    recentAccepted: [
      {
        id: 'lc-1',
        title: 'Two Sum',
        titleSlug: 'two-sum',
        submittedAt: '2026-12-30T09:00:00.000Z',
      },
      {
        id: 'lc-2',
        title: 'Valid Anagram',
        titleSlug: 'valid-anagram',
        submittedAt: '2026-12-10T09:00:00.000Z',
      },
    ],
    profileFetchedAt: NOW_ISO,
    lastSyncedAt: NOW_ISO,
    ...overrides,
  };
}

describe('deterministic LeetCode practice recommendations', () => {
  it('handles insufficient data cleanly without fabricating problems or zero counts', () => {
    const result = buildDailyRecommendations({
      leetcode: null,
      upcomingContests: [],
      dailyGoal: 3,
      nowMs: NOW_MS,
    });

    expect(result.hasEnoughData).toBe(false);
    expect(result.solvedTodayCount).toBeNull();
    expect(result.recommendations).toEqual([]);
  });

  it('produces identical output on repeated runs', () => {
    const input = {
      leetcode: makeLcSnapshot(),
      upcomingContests: [] as ContestItem[],
      dailyGoal: 4,
      nowMs: NOW_MS,
    };

    expect(buildDailyRecommendations(input)).toEqual(buildDailyRecommendations(input));
  });

  it('surfaces difficulty progression and revision grounded in LeetCode submissions', () => {
    const result = buildDailyRecommendations({
      leetcode: makeLcSnapshot(),
      upcomingContests: [],
      dailyGoal: 5,
      nowMs: NOW_MS,
    });

    const ids = result.recommendations.map((r) => r.id);
    expect(ids).toContain('lc-prog-medium');
    expect(ids).toContain('lc-rev-valid-anagram');
    expect(result.solvedTodayCount).toBe(1);

    const rev = result.recommendations.find((r) => r.id === 'lc-rev-valid-anagram')!;
    expect(rev.confidence).toBe('evidence');
    expect(rev.problemUrl).toBe('https://leetcode.com/problems/valid-anagram/');

    const prog = result.recommendations.find((r) => r.id === 'lc-prog-medium')!;
    expect(prog.confidence).toBe('guidance');
    expect(prog.problemUrl).toBeNull();
  });

  it('respects dismissed IDs and surfaces upcoming contest prep and consistency gap', () => {
    const contest: ContestItem = {
      id: 'weekly-contest-500',
      platform: 'leetcode',
      name: 'Weekly Contest 500',
      startAtUtc: '2026-12-31T12:00:00.000Z',
      endAtUtc: '2026-12-31T13:30:00.000Z',
      durationSeconds: 5400,
      url: 'https://leetcode.com/contest/weekly-contest-500/',
      source: 'unofficial_graphql',
      fetchedAt: NOW_ISO,
    };

    const staleLc = makeLcSnapshot({
      recentAccepted: [
        {
          id: 'lc-old',
          title: 'Old Problem',
          titleSlug: 'old-problem',
          submittedAt: '2026-12-10T09:00:00.000Z',
        },
      ],
    });

    const result = buildDailyRecommendations({
      leetcode: staleLc,
      upcomingContests: [contest],
      dailyGoal: 5,
      dismissedIds: ['lc-rev-old-problem'],
      nowMs: NOW_MS,
    });

    const ids = result.recommendations.map((r) => r.id);
    expect(ids).not.toContain('lc-rev-old-problem');
    expect(ids).toContain('prep-leetcode-weekly-contest-500');
    expect(ids).toContain('consistency-gap');
  });
});
