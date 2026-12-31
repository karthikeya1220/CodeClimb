import { buildLeetCodeHomeSummary, buildLeetCodeProblemUrl } from '@/platforms/summary';
import type { PlatformAccount } from '@/types';

const makeAccount = (username: string): PlatformAccount => ({
  id: 'acc-leetcode',
  userId: 'user-1',
  platform: 'leetcode',
  username,
  verificationStatus: 'unverified',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
});

describe('LeetCode home summary', () => {
  it('handles no linked account without fabricating zeros', () => {
    const summary = buildLeetCodeHomeSummary({
      accounts: [],
      leetcode: { snapshot: null, error: null },
    });

    expect(summary.linked).toBe(false);
    expect(summary.freshness).toBe('not_linked');
    expect(summary.solvedTotal).toBeNull();
    expect(summary.contestRating).toBeNull();
    expect(summary.recentActivity).toEqual([]);
  });

  it('returns cached stats, preserves genuine zeros, and prioritizes error freshness', () => {
    const cached = buildLeetCodeHomeSummary({
      accounts: [makeAccount('alice_lc')],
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
        fromCache: true,
        error: null,
      },
    });

    expect(cached.linked).toBe(true);
    expect(cached.freshness).toBe('cached');
    expect(cached.solvedTotal).toBe(0);
    expect(cached.contestRating).toBeNull();
    expect(cached.recentActivity[0].url).toBe('https://leetcode.com/problems/two-sum/');

    const errored = buildLeetCodeHomeSummary({
      accounts: [makeAccount('alice_lc')],
      leetcode: {
        snapshot: null,
        fromCache: false,
        error: 'Rate limited',
      },
    });
    expect(errored.freshness).toBe('error');
    expect(errored.error).toBe('Rate limited');
  });

  it('validates constructed LeetCode problem URLs safely', () => {
    expect(buildLeetCodeProblemUrl('two-sum')).toBe('https://leetcode.com/problems/two-sum/');
    expect(buildLeetCodeProblemUrl('two sum;alert(1)')).toBeNull();
  });
});
