import { syncLeetCodeFromCache } from '@/background/leetcode-sync';
import type { AppDatabase } from '@/db';
import type { RawLeetCodeProfileResponse } from '@/platforms/leetcode/api';

const NOW_MS = Date.parse('2027-01-05T08:00:00.000Z');

function makeFakeDb(options: { cachedAccounts?: boolean } = {}) {
  const calls: { sql: string; params: unknown[] }[] = [];
  const db = {
    async getFirstAsync(sql: string, ...params: unknown[]) {
      calls.push({ sql, params });
      if (sql.includes('SELECT payload, fetched_at FROM server_cache')) {
        if (options.cachedAccounts === false) return null;
        return {
          payload: JSON.stringify([
            {
              id: 'acc-1',
              userId: 'user-1',
              platform: 'leetcode',
              username: 'Lee215',
              verificationStatus: 'unverified',
              createdAt: '2027-01-01T00:00:00.000Z',
              updatedAt: '2027-01-01T00:00:00.000Z',
            },
          ]),
          fetched_at: '2027-01-04T00:00:00.000Z',
        };
      }
      return null;
    },
    async runAsync(sql: string, ...params: unknown[]) {
      calls.push({ sql, params });
      return { lastInsertRowId: 0, changes: 1 };
    },
    async getAllAsync() {
      return [];
    },
    async withTransactionAsync(fn: () => Promise<void>) {
      await fn();
    },
  };
  return { db: db as unknown as AppDatabase, calls };
}

const rawProfile: RawLeetCodeProfileResponse = {
  matchedUser: {
    username: 'Lee215',
    profile: { ranking: 1234 },
    submitStatsGlobal: {
      acSubmissionNum: [
        { difficulty: 'All', count: 725 },
        { difficulty: 'Easy', count: 129 },
        { difficulty: 'Medium', count: 438 },
        { difficulty: 'Hard', count: 158 },
      ],
    },
  },
  userContestRanking: { rating: 2204.3, globalRanking: 7738, attendedContestsCount: 27 },
  recentAcSubmissionList: [
    { id: '1', title: 'Two Sum', titleSlug: 'two-sum', timestamp: '1799000000' },
  ],
};

describe('syncLeetCodeFromCache', () => {
  const sessionUser = { id: 'user-1', email: 'user@example.com' };

  it('returns false without a signed-in session and touches nothing', async () => {
    const { db, calls } = makeFakeDb();
    const fetchProfile = jest.fn();
    const getSessionUser = jest.fn(async () => null);
    await expect(
      syncLeetCodeFromCache(db, { fetchProfile, getSessionUser, nowMs: NOW_MS }),
    ).resolves.toBe(false);
    expect(fetchProfile).not.toHaveBeenCalled();
    expect(calls).toHaveLength(0);
  });

  it('returns false when the session user has no cached LeetCode account', async () => {
    const { db, calls } = makeFakeDb({ cachedAccounts: false });
    const fetchProfile = jest.fn();
    await expect(
      syncLeetCodeFromCache(db, {
        fetchProfile,
        getSessionUser: async () => sessionUser,
        nowMs: NOW_MS,
      }),
    ).resolves.toBe(false);
    expect(fetchProfile).not.toHaveBeenCalled();
    // Only the account-cache read ran — no snapshot/progress writes.
    expect(calls).toHaveLength(1);
    expect(calls[0].sql).toContain('SELECT payload, fetched_at');
  });

  it('syncs the linked LeetCode account and records snapshot + solved problems', async () => {
    const { db, calls } = makeFakeDb();
    const fetchProfile = jest.fn(async () => rawProfile);

    await expect(
      syncLeetCodeFromCache(db, {
        fetchProfile,
        getSessionUser: async () => sessionUser,
        nowMs: NOW_MS,
      }),
    ).resolves.toBe(true);
    expect(fetchProfile).toHaveBeenCalledWith('Lee215');

    const sqls = calls.map((c) => c.sql);
    expect(sqls.some((sql) => sql.includes('INSERT INTO leetcode_cache'))).toBe(true);
    expect(sqls.some((sql) => sql.includes('INSERT INTO progress_snapshots'))).toBe(true);
    expect(sqls.some((sql) => sql.includes('INSERT OR IGNORE INTO solved_problems'))).toBe(true);

    // Account lookup and every write are scoped to the SESSION user id, never
    // to whichever accounts row happened to be fetched last.
    const cacheRead = calls.find((c) => c.sql.includes('SELECT payload, fetched_at'));
    expect(cacheRead?.params).toEqual(['user-1', 'accounts']);
    const solvedCall = calls.find((c) => c.sql.includes('INSERT OR IGNORE INTO solved_problems'));
    expect(solvedCall?.params.slice(0, 3)).toEqual(['user-1', 'two-sum', 'Two Sum']);
    const snapshotCall = calls.find((c) => c.sql.includes('INSERT INTO leetcode_cache'));
    expect(snapshotCall?.params[0]).toBe('user-1');
  });

  it('treats a failing session lookup as nothing to sync', async () => {
    const { db, calls } = makeFakeDb();
    const fetchProfile = jest.fn();
    const getSessionUser = jest.fn(async () => {
      throw new Error('Could not restore the session.');
    });
    await expect(
      syncLeetCodeFromCache(db, { fetchProfile, getSessionUser, nowMs: NOW_MS }),
    ).resolves.toBe(false);
    expect(fetchProfile).not.toHaveBeenCalled();
    expect(calls).toHaveLength(0);
  });

  it('propagates fetch failures so the task reports failure', async () => {
    const { db, calls } = makeFakeDb();
    const fetchProfile = jest.fn(async () => {
      throw new Error('offline');
    });
    await expect(
      syncLeetCodeFromCache(db, {
        fetchProfile,
        getSessionUser: async () => sessionUser,
        nowMs: NOW_MS,
      }),
    ).rejects.toThrow('offline');
    expect(calls.some((c) => c.sql.includes('INSERT INTO leetcode_cache'))).toBe(false);
  });
});
