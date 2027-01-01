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

  it('mixes due SM-2 review items into Today and skips future or done items', () => {
    const now = new Date(NOW_MS);
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const result = buildDailyRecommendations({
      leetcode: makeLcSnapshot(),
      upcomingContests: [],
      dailyGoal: 5,
      nowMs: NOW_MS,
      reviewItems: [
        { id: 2, title: 'Two Sum', dueDate: todayKey, topic: 'Array', done: false },
        { id: 3, title: 'Valid Anagram', dueDate: '2999-01-01', topic: null, done: false },
        { id: 4, title: 'Old Due Item', dueDate: '2026-12-01', topic: 'Graphs', done: true },
      ],
    });

    const ids = result.recommendations.map((r) => r.id);
    expect(ids).toContain('sr-due-2');
    expect(ids).not.toContain('sr-due-3');
    expect(ids).not.toContain('sr-due-4');

    const due = result.recommendations.find((r) => r.id === 'sr-due-2')!;
    expect(due.category).toBe('revision');
    expect(due.confidence).toBe('evidence');
    expect(due.problemUrl).toBeNull();
    expect(due.explanation).toContain('Array');
  });

  it('picks an unsolved problem from the weakest solved catalog topic', () => {
    const catalog = [
      {
        id: 'two-sum',
        title: 'Two Sum',
        difficulty: 'easy' as const,
        topics: ['Array', 'Hash Table'],
      },
      {
        id: 'valid-palindrome',
        title: 'Valid Palindrome',
        difficulty: 'easy' as const,
        topics: ['String', 'Two Pointers'],
      },
      {
        id: '3sum',
        title: '3Sum',
        difficulty: 'medium' as const,
        topics: ['Array', 'Two Pointers'],
      },
      {
        id: 'trapping-rain-water',
        title: 'Trapping Rain Water',
        difficulty: 'hard' as const,
        topics: ['Array', 'Two Pointers'],
      },
    ];

    const result = buildDailyRecommendations({
      leetcode: makeLcSnapshot(),
      upcomingContests: [],
      dailyGoal: 5,
      nowMs: NOW_MS,
      catalogProblems: catalog,
      solvedSlugs: ['two-sum', 'valid-palindrome'],
    });

    const weak = result.recommendations.find((r) => r.id.startsWith('lc-weak-'))!;
    expect(weak).toBeDefined();
    expect(weak.id).toBe('lc-weak-array-3sum');
    expect(weak.confidence).toBe('evidence');
    expect(weak.problemUrl).toBe('https://leetcode.com/problems/3sum/');
    expect(weak.explanation).toContain('1 of 3 Array');

    const dismissed = buildDailyRecommendations({
      leetcode: makeLcSnapshot(),
      upcomingContests: [],
      dailyGoal: 5,
      nowMs: NOW_MS,
      catalogProblems: catalog,
      solvedSlugs: ['two-sum', 'valid-palindrome'],
      dismissedIds: ['lc-weak-array-3sum'],
    });
    const nextWeak = dismissed.recommendations.find((r) => r.id.startsWith('lc-weak-'))!;
    expect(nextWeak.id).toBe('lc-weak-array-trapping-rain-water');
  });
});
