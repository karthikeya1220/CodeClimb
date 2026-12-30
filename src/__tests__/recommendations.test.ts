import type { ContestItem } from '@/platforms/contests/types';
import type { LeetCodeSnapshot } from '@/platforms/leetcode/types';
import type { CodeforcesSnapshot } from '@/platforms/types';
import { buildDailyRecommendations } from '@/recommendations/engine';

const NOW_ISO = '2026-12-30T12:00:00.000Z';
const NOW_MS = Date.parse(NOW_ISO);

function makeCfSnapshot(overrides: Partial<CodeforcesSnapshot> = {}): CodeforcesSnapshot {
  return {
    handleKey: 'alice',
    profile: {
      handle: 'Alice',
      rating: 1400,
      maxRating: 1450,
      rank: 'specialist',
      maxRank: 'specialist',
      contribution: 0,
      titlePhoto: null,
    },
    ratingHistory: [],
    submissions: [
      {
        submissionId: 1,
        problemId: '1900-B',
        contestId: 1900,
        problemIndex: 'B',
        problemName: 'Laura and Operations',
        problemRating: 900,
        tags: ['dp', 'math'],
        submittedAt: '2026-12-29T10:00:00.000Z',
        verdict: 'WRONG_ANSWER',
        programmingLanguage: 'C++20',
      },
      {
        submissionId: 2,
        problemId: '1900-B',
        contestId: 1900,
        problemIndex: 'B',
        problemName: 'Laura and Operations',
        problemRating: 900,
        tags: ['dp', 'math'],
        submittedAt: '2026-12-29T11:00:00.000Z',
        verdict: 'TIME_LIMIT_EXCEEDED',
        programmingLanguage: 'C++20',
      },
      {
        submissionId: 3,
        problemId: '1800-A',
        contestId: 1800,
        problemIndex: 'A',
        problemName: 'Old Solved Problem',
        problemRating: 800,
        tags: ['strings'],
        submittedAt: '2026-12-10T08:00:00.000Z',
        verdict: 'OK',
        programmingLanguage: 'C++20',
      },
    ],
    solvedProblems: [
      {
        submissionId: 3,
        problemId: '1800-A',
        contestId: 1800,
        problemIndex: 'A',
        problemName: 'Old Solved Problem',
        problemRating: 800,
        tags: ['strings'],
        submittedAt: '2026-12-10T08:00:00.000Z',
        verdict: 'OK',
        programmingLanguage: 'C++20',
      },
    ],
    stats: {
      currentRating: 1400,
      maxRating: 1450,
      currentRank: 'specialist',
      maxRank: 'specialist',
      ratedContests: 5,
      totalSubmissions: 3,
      acceptedSubmissions: 1,
      failedAttempts: 2,
      uniqueSolvedCount: 1,
      submissionsTruncated: false,
    },
    profileFetchedAt: NOW_ISO,
    lastSyncedAt: NOW_ISO,
    ...overrides,
  };
}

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
    ],
    profileFetchedAt: NOW_ISO,
    lastSyncedAt: NOW_ISO,
    ...overrides,
  };
}

describe('deterministic practice recommendations', () => {
  it('handles insufficient data cleanly without fabricating problems or zero counts', () => {
    const result = buildDailyRecommendations({
      codeforces: null,
      leetcode: null,
      codechef: null,
      upcomingContests: [],
      dailyGoal: 3,
      nowMs: NOW_MS,
    });

    expect(result.hasEnoughData).toBe(false);
    expect(result.solvedTodayCount).toBeNull();
    expect(result.recommendations).toEqual([]);
  });

  it('produces identical output on repeated runs (deterministic & stable tie-breaking)', () => {
    const input = {
      codeforces: makeCfSnapshot(),
      leetcode: makeLcSnapshot(),
      codechef: null,
      upcomingContests: [] as ContestItem[],
      dailyGoal: 4,
      nowMs: NOW_MS,
    };

    const run1 = buildDailyRecommendations(input);
    const run2 = buildDailyRecommendations(input);
    expect(run1).toEqual(run2);
  });

  it('surfaces repeated failed attempts, weak tags, revisions, and progression without inferring weakness from 1 fail', () => {
    const result = buildDailyRecommendations({
      codeforces: makeCfSnapshot(),
      leetcode: makeLcSnapshot(),
      codechef: null,
      upcomingContests: [],
      dailyGoal: 5,
      nowMs: NOW_MS,
    });

    const ids = result.recommendations.map((r) => r.id);
    expect(ids).toContain('cf-retry-1900-B');
    expect(ids).toContain('cf-tag-dp');
    expect(ids).toContain('cf-rev-1800-A');
    expect(ids).toContain('lc-prog-medium');
    expect(result.solvedTodayCount).toBe(1);

    // Retry item has validated real URL; guidance items never invent URLs.
    const retry = result.recommendations.find((r) => r.id === 'cf-retry-1900-B')!;
    expect(retry.confidence).toBe('evidence');
    expect(retry.problemUrl).toBe('https://codeforces.com/problemset/problem/1900/B');

    const tag = result.recommendations.find((r) => r.id === 'cf-tag-dp')!;
    expect(tag.confidence).toBe('guidance');
    expect(tag.problemUrl).toBeNull();

    // Single failure must NOT produce a weak tag recommendation.
    const singleFailCf = makeCfSnapshot({
      submissions: [makeCfSnapshot().submissions[0]],
    });
    const singleRes = buildDailyRecommendations({
      codeforces: singleFailCf,
      leetcode: null,
      codechef: null,
      upcomingContests: [],
      dailyGoal: 3,
      nowMs: NOW_MS,
    });
    expect(singleRes.recommendations.some((r) => r.category === 'weak_area')).toBe(false);
  });

  it('respects dismissed IDs and surfaces upcoming contest prep + consistency gap', () => {
    const contest: ContestItem = {
      id: '2306',
      platform: 'codeforces',
      name: 'Hello 2027',
      startAtUtc: '2026-12-31T12:00:00.000Z',
      endAtUtc: '2026-12-31T15:00:00.000Z',
      durationSeconds: 10800,
      url: 'https://codeforces.com/contest/2306',
      source: 'official_api',
      fetchedAt: NOW_ISO,
    };

    const result = buildDailyRecommendations({
      codeforces: makeCfSnapshot(),
      leetcode: null,
      codechef: null,
      upcomingContests: [contest],
      dailyGoal: 5,
      dismissedIds: ['cf-retry-1900-B'],
      nowMs: NOW_MS,
    });

    const ids = result.recommendations.map((r) => r.id);
    expect(ids).not.toContain('cf-retry-1900-B');
    expect(ids).toContain('prep-codeforces-2306');
    expect(ids).toContain('consistency-gap');
  });
});
