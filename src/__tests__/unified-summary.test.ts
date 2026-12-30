import {
  buildCodeforcesProblemUrl,
  buildLeetCodeProblemUrl,
  buildUnifiedDashboard,
} from '@/platforms/summary';
import type { PlatformAccount } from '@/types';

const makeAccount = (platform: PlatformAccount['platform'], username: string): PlatformAccount => ({
  id: `acc-${platform}`,
  userId: 'user-1',
  platform,
  username,
  verificationStatus: 'unverified',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
});

describe('unified dashboard summary', () => {
  it('handles no linked accounts without fabricating zeros', () => {
    const summary = buildUnifiedDashboard({
      accounts: [],
      codeforces: { snapshot: null, error: null },
      leetcode: { snapshot: null, error: null },
      codechef: { snapshot: null, error: null },
    });

    expect(summary.linkedCount).toBe(0);
    expect(summary.hasAnyStats).toBe(false);
    expect(summary.recentActivity).toEqual([]);
    for (const row of summary.platforms) {
      expect(row.freshness).toBe('not_linked');
      expect(row.solved).toBeNull();
      expect(row.rating).toBeNull();
      expect(row.source).toBe('none');
    }
  });

  it('handles a single linked platform cleanly with partial availability', () => {
    const summary = buildUnifiedDashboard({
      accounts: [makeAccount('codeforces', 'tourist')],
      codeforces: {
        snapshot: {
          handleKey: 'tourist',
          profile: {
            handle: 'Tourist',
            rating: 3160,
            maxRating: 4009,
            rank: 'legendary grandmaster',
            maxRank: 'legendary grandmaster',
            contribution: 100,
            titlePhoto: null,
          },
          ratingHistory: [],
          submissions: [],
          solvedProblems: [
            {
              submissionId: 1,
              problemId: '1900-A',
              contestId: 1900,
              problemIndex: 'A',
              problemName: 'Cover in Water',
              problemRating: 800,
              tags: ['dp'],
              submittedAt: '2026-12-30T10:00:00.000Z',
              verdict: 'OK',
              programmingLanguage: 'C++20',
            },
          ],
          stats: {
            currentRating: 3160,
            maxRating: 4009,
            currentRank: 'legendary grandmaster',
            maxRank: 'legendary grandmaster',
            ratedContests: 312,
            totalSubmissions: 1000,
            acceptedSubmissions: 500,
            failedAttempts: 500,
            uniqueSolvedCount: 420,
            submissionsTruncated: true,
          },
          profileFetchedAt: '2026-12-30T10:05:00.000Z',
          lastSyncedAt: '2026-12-30T10:05:00.000Z',
        },
        fromCache: true,
        error: null,
      },
      leetcode: { snapshot: null, error: null },
      codechef: { snapshot: null, error: null },
    });

    expect(summary.linkedCount).toBe(1);
    expect(summary.hasAnyStats).toBe(true);
    const cf = summary.platforms.find((r) => r.platform === 'codeforces')!;
    expect(cf.freshness).toBe('cached');
    expect(cf.source).toBe('official_api');
    expect(cf.solved).toBe(420);
    expect(cf.solvedNote).toBe('latest 1000 subs');
    expect(summary.recentActivity).toHaveLength(1);
    expect(summary.recentActivity[0].url).toBe('https://codeforces.com/problemset/problem/1900/A');
  });

  it('keeps all three platforms separate, preserves manual source, and merges activity chronologically', () => {
    const summary = buildUnifiedDashboard({
      accounts: [
        makeAccount('codeforces', 'alice'),
        makeAccount('leetcode', 'alice_lc'),
        makeAccount('codechef', 'alice_cc'),
      ],
      codeforces: {
        snapshot: {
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
          submissions: [],
          solvedProblems: [
            {
              submissionId: 1,
              problemId: '100-A',
              contestId: 100,
              problemIndex: 'A',
              problemName: 'Old Problem',
              problemRating: null,
              tags: [],
              submittedAt: '2026-12-01T00:00:00.000Z',
              verdict: 'OK',
              programmingLanguage: 'Python 3',
            },
          ],
          stats: {
            currentRating: 1400,
            maxRating: 1450,
            currentRank: 'specialist',
            maxRank: 'specialist',
            ratedContests: 5,
            totalSubmissions: 10,
            acceptedSubmissions: 5,
            failedAttempts: 5,
            uniqueSolvedCount: 5,
            submissionsTruncated: false,
          },
          profileFetchedAt: '2026-12-30T09:00:00.000Z',
          lastSyncedAt: '2026-12-30T09:00:00.000Z',
        },
        fromCache: false,
        error: null,
      },
      leetcode: {
        snapshot: {
          usernameKey: 'alice_lc',
          username: 'alice_lc',
          profileRanking: 120000,
          solved: { total: 0, easy: 0, medium: 0, hard: 0 },
          contest: { rating: null, globalRanking: null, attendedContestsCount: 0 },
          recentAccepted: [
            {
              id: 'lc-1',
              title: 'Two Sum',
              titleSlug: 'two-sum',
              submittedAt: '2026-12-29T12:00:00.000Z',
            },
          ],
          profileFetchedAt: '2026-12-30T09:05:00.000Z',
          lastSyncedAt: '2026-12-30T09:05:00.000Z',
        },
        fromCache: false,
        error: 'Rate limited',
      },
      codechef: {
        snapshot: {
          usernameKey: 'alice_cc',
          username: 'alice_cc',
          source: 'manual',
          rating: 1700,
          highestRating: 1750,
          stars: 3,
          globalRank: 5000,
          countryRank: 3000,
          totalSolved: null,
          ownershipVerified: false,
          lastUpdatedAt: '2026-12-28T00:00:00.000Z',
        },
        error: null,
      },
    });

    expect(summary.linkedCount).toBe(3);
    const cf = summary.platforms.find((r) => r.platform === 'codeforces')!;
    const lc = summary.platforms.find((r) => r.platform === 'leetcode')!;
    const cc = summary.platforms.find((r) => r.platform === 'codechef')!;

    expect(cf.freshness).toBe('fresh');
    // Error status takes precedence over stale/fresh data.
    expect(lc.freshness).toBe('error');
    expect(lc.source).toBe('unofficial_graphql');
    // Genuine zero stays 0, while missing CodeChef solved stays null.
    expect(lc.solved).toBe(0);
    expect(cc.solved).toBeNull();
    expect(cc.freshness).toBe('manual');
    expect(cc.source).toBe('manual');

    // Recent activity is newest-first and contains zero fabricated CodeChef items.
    expect(summary.recentActivity.map((item) => item.platform)).toEqual(['leetcode', 'codeforces']);
    expect(summary.recentActivity[0].url).toBe('https://leetcode.com/problems/two-sum/');
  });

  it('validates constructed problem URLs safely', () => {
    expect(buildCodeforcesProblemUrl(1900, 'A1')).toBe(
      'https://codeforces.com/problemset/problem/1900/A1',
    );
    expect(buildCodeforcesProblemUrl(null, 'A')).toBeNull();
    expect(buildCodeforcesProblemUrl(-1, 'A')).toBeNull();
    expect(buildCodeforcesProblemUrl(1900, '../evil')).toBeNull();

    expect(buildLeetCodeProblemUrl('two-sum')).toBe('https://leetcode.com/problems/two-sum/');
    expect(buildLeetCodeProblemUrl('two sum;alert(1)')).toBeNull();
  });
});
