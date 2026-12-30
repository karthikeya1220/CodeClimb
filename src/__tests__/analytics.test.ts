import {
  classifyTopicEstimate,
  codeforcesRatingBand,
  computeSkillAnalytics,
} from '@/analytics/engine';
import { loadProgressSnapshots, recordProgressSnapshot } from '@/analytics/snapshots';
import type { LeetCodeSnapshot } from '@/platforms/leetcode/types';
import type { CodeforcesSnapshot } from '@/platforms/types';
import { createFakeDb } from './helpers/fake-db';

const NOW_ISO = '2026-12-30T12:00:00.000Z';
const NOW_MS = Date.parse(NOW_ISO);

function makeCfSnapshot(): CodeforcesSnapshot {
  const subs: CodeforcesSnapshot['submissions'] = [
    // dp: 5 unique problems attempted, 4 accepted (4/5 = 80% -> consistent)
    {
      submissionId: 1,
      problemId: '1-A',
      contestId: 1,
      problemIndex: 'A',
      problemName: 'DP 1',
      problemRating: 900,
      tags: ['dp'],
      submittedAt: '2026-12-30T09:00:00.000Z',
      verdict: 'OK',
      programmingLanguage: 'C++20',
    },
    // Duplicate AC for same problem 1-A must not inflate uniqueSolved or attemptedProblems
    {
      submissionId: 2,
      problemId: '1-A',
      contestId: 1,
      problemIndex: 'A',
      problemName: 'DP 1',
      problemRating: 900,
      tags: ['dp'],
      submittedAt: '2026-12-30T09:10:00.000Z',
      verdict: 'OK',
      programmingLanguage: 'C++20',
    },
    {
      submissionId: 3,
      problemId: '1-B',
      contestId: 1,
      problemIndex: 'B',
      problemName: 'DP 2',
      problemRating: 1100,
      tags: ['dp'],
      submittedAt: '2026-12-29T09:00:00.000Z',
      verdict: 'OK',
      programmingLanguage: 'C++20',
    },
    {
      submissionId: 4,
      problemId: '1-C',
      contestId: 1,
      problemIndex: 'C',
      problemName: 'DP 3',
      problemRating: 1300,
      tags: ['dp'],
      submittedAt: '2026-12-28T09:00:00.000Z',
      verdict: 'OK',
      programmingLanguage: 'C++20',
    },
    {
      submissionId: 5,
      problemId: '1-D',
      contestId: 1,
      problemIndex: 'D',
      problemName: 'DP 4',
      problemRating: 1500,
      tags: ['dp'],
      submittedAt: '2026-12-25T09:00:00.000Z',
      verdict: 'WRONG_ANSWER',
      programmingLanguage: 'C++20',
    },
    {
      submissionId: 6,
      problemId: '1-E',
      contestId: 1,
      problemIndex: 'E',
      problemName: 'DP 5',
      problemRating: null,
      tags: ['dp'],
      submittedAt: '2026-12-24T09:00:00.000Z',
      verdict: 'OK',
      programmingLanguage: 'C++20',
    },
    // graphs: 3 attempted, 0 accepted -> needs_practice
    {
      submissionId: 7,
      problemId: '2-A',
      contestId: 2,
      problemIndex: 'A',
      problemName: 'G1',
      problemRating: 1600,
      tags: ['graphs'],
      submittedAt: 'bad-timestamp',
      verdict: 'WRONG_ANSWER',
      programmingLanguage: 'C++20',
    },
    {
      submissionId: 8,
      problemId: '2-B',
      contestId: 2,
      problemIndex: 'B',
      problemName: 'G2',
      problemRating: 1600,
      tags: ['graphs'],
      submittedAt: '2026-12-20T09:00:00.000Z',
      verdict: 'TIME_LIMIT_EXCEEDED',
      programmingLanguage: 'C++20',
    },
    {
      submissionId: 9,
      problemId: '2-C',
      contestId: 2,
      problemIndex: 'C',
      problemName: 'G3',
      problemRating: 1950,
      tags: ['graphs'],
      submittedAt: '2026-12-19T09:00:00.000Z',
      verdict: 'WRONG_ANSWER',
      programmingLanguage: 'C++20',
    },
    // math: only 1 attempted -> insufficient_data
    {
      submissionId: 10,
      problemId: '3-A',
      contestId: 3,
      problemIndex: 'A',
      problemName: 'M1',
      problemRating: 800,
      tags: ['math'],
      submittedAt: '2026-12-18T09:00:00.000Z',
      verdict: 'OK',
      programmingLanguage: 'C++20',
    },
  ];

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
    submissions: subs,
    solvedProblems: subs.filter((s) => s.verdict === 'OK'),
    stats: {
      currentRating: 1400,
      maxRating: 1450,
      currentRank: 'specialist',
      maxRank: 'specialist',
      ratedContests: 5,
      totalSubmissions: subs.length,
      acceptedSubmissions: 6,
      failedAttempts: 4,
      uniqueSolvedCount: 5,
      submissionsTruncated: true,
    },
    profileFetchedAt: NOW_ISO,
    lastSyncedAt: NOW_ISO,
  };
}

const makeLcSnapshot = (): LeetCodeSnapshot => ({
  usernameKey: 'alice_lc',
  username: 'alice_lc',
  profileRanking: 40000,
  solved: { total: 50, easy: 25, medium: 20, hard: 5 },
  contest: { rating: 1750, globalRanking: 9000, attendedContestsCount: 6 },
  recentAccepted: [],
  profileFetchedAt: NOW_ISO,
  lastSyncedAt: NOW_ISO,
});

describe('skill analytics engine', () => {
  it('classifies topics with documented minimum evidence thresholds', () => {
    expect(classifyTopicEstimate(1, 1, 1.0)).toBe('insufficient_data');
    expect(classifyTopicEstimate(2, 2, 1.0)).toBe('insufficient_data');
    expect(classifyTopicEstimate(3, 0, 0.0)).toBe('needs_practice');
    expect(classifyTopicEstimate(4, 1, 0.4)).toBe('needs_practice');
    expect(classifyTopicEstimate(3, 2, 0.5)).toBe('improving');
    expect(classifyTopicEstimate(5, 4, 0.8)).toBe('consistent');
  });

  it('maps Codeforces ratings into consistent bands', () => {
    expect(codeforcesRatingBand(null)).toBe('Unrated');
    expect(codeforcesRatingBand(800)).toBe('800–999');
    expect(codeforcesRatingBand(1100)).toBe('1000–1199');
    expect(codeforcesRatingBand(1300)).toBe('1200–1399');
    expect(codeforcesRatingBand(1500)).toBe('1400–1599');
    expect(codeforcesRatingBand(1700)).toBe('1600–1899');
    expect(codeforcesRatingBand(2100)).toBe('1900+');
  });

  it('handles empty data cleanly without coercing missing activity to zero', () => {
    const res = computeSkillAnalytics({
      codeforces: null,
      leetcode: null,
      codechef: null,
      nowMs: NOW_MS,
    });

    expect(res.topics).toEqual([]);
    expect(res.cfDifficultyBands).toEqual([]);
    expect(res.lcDifficulty).toBeNull();
    expect(res.activity.hasSubmissionData).toBe(false);
    expect(res.activity.weeklyUniqueSolved).toBeNull();
    expect(res.activity.currentStreakDays).toBeNull();
    expect(res.activity.longestStreakDays).toBeNull();
  });

  it('deduplicates topic problems, computes streaks, ignores bad timestamps, and flags limitations', () => {
    const res = computeSkillAnalytics({
      codeforces: makeCfSnapshot(),
      leetcode: makeLcSnapshot(),
      codechef: null,
      nowMs: NOW_MS,
    });

    const dp = res.topics.find((t) => t.topic === 'dp')!;
    expect(dp.attemptedProblems).toBe(5);
    expect(dp.acceptedProblems).toBe(4);
    expect(dp.acceptedSubmissions).toBe(5);
    expect(dp.failedSubmissions).toBe(1);
    expect(dp.classification).toBe('consistent');

    const graphs = res.topics.find((t) => t.topic === 'graphs')!;
    expect(graphs.classification).toBe('needs_practice');

    const math = res.topics.find((t) => t.topic === 'math')!;
    expect(math.classification).toBe('insufficient_data');

    // Dec 30, Dec 29, Dec 28 are 3 consecutive active days (duplicate AC on 1-A counted once).
    expect(res.activity.currentStreakDays).toBe(3);
    expect(res.activity.longestStreakDays).toBe(3);
    expect(res.activity.weeklyUniqueSolved).toBe(4);
    expect(res.lcDifficulty).toEqual({ total: 50, easy: 25, medium: 20, hard: 5 });
    expect(res.limitations.some((note) => /1,000/.test(note))).toBe(true);
  });
});

describe('historical progress snapshots', () => {
  it('deduplicates snapshots per (user, platform, local day) and isolates users', async () => {
    const db = createFakeDb();
    await recordProgressSnapshot(
      db,
      'user-1',
      'codeforces',
      { totalSolved: 10, rating: 1400, contests: 5 },
      Date.parse('2026-12-30T08:00:00.000Z'),
    );
    // Same local day overwrites cleanly instead of duplicating.
    await recordProgressSnapshot(
      db,
      'user-1',
      'codeforces',
      { totalSolved: 12, rating: 1420, contests: 5 },
      Date.parse('2026-12-30T11:00:00.000Z'),
    );
    await recordProgressSnapshot(
      db,
      'user-2',
      'codeforces',
      { totalSolved: 99, rating: 2000, contests: 40 },
      Date.parse('2026-12-30T11:00:00.000Z'),
    );

    const user1Snaps = await loadProgressSnapshots(db, 'user-1', 'codeforces');
    expect(user1Snaps).toHaveLength(1);
    expect(user1Snaps[0].payload.totalSolved).toBe(12);
    expect(user1Snaps[0].payload.rating).toBe(1420);
  });
});
