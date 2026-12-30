import { LeetCodeApiError } from '@/platforms/leetcode/api';
import { createLeetCodeStore, type LeetCodeApiDeps } from '@/store/leetcode';
import { createFakeDb } from './helpers/fake-db';

function makeDeps(overrides: Partial<LeetCodeApiDeps> = {}): LeetCodeApiDeps {
  return {
    fetchProfile: jest.fn(async (username) => ({
      matchedUser: {
        username: username === 'lee215' ? 'Lee215' : username,
        profile: { ranking: 50000 },
        submitStatsGlobal: {
          acSubmissionNum: [
            { difficulty: 'All', count: 100 },
            { difficulty: 'Easy', count: 40 },
            { difficulty: 'Medium', count: 50 },
            { difficulty: 'Hard', count: 10 },
          ],
        },
      },
      userContestRanking: { rating: 1950.4, globalRanking: 12000, attendedContestsCount: 15 },
      recentAcSubmissionList: [
        { id: '99', title: 'Two Sum', titleSlug: 'two-sum', timestamp: '1700000000' },
      ],
    })),
    ...overrides,
  };
}

describe('leetcode store', () => {
  it('syncs, persists to SQLite, hydrates cache-first, and isolates per user', async () => {
    const db = createFakeDb();
    const store1 = createLeetCodeStore(makeDeps());

    expect(await store1.getState().sync(db, 'user-1', 'lee215')).toBe(true);
    expect(store1.getState().snapshot?.username).toBe('Lee215');
    expect(store1.getState().snapshot?.solved.total).toBe(100);
    expect(store1.getState().snapshot?.contest.rating).toBe(1950);
    expect(store1.getState().fromCache).toBe(false);

    const deps2 = makeDeps();
    const store2 = createLeetCodeStore(deps2);
    await store2.getState().hydrate(db, 'user-1', 'LEE215');
    expect(store2.getState().status).toBe('ready');
    expect(store2.getState().fromCache).toBe(true);
    expect(deps2.fetchProfile).not.toHaveBeenCalled();

    const otherUser = createLeetCodeStore(makeDeps());
    await otherUser.getState().hydrate(db, 'user-2', 'lee215');
    expect(otherUser.getState().snapshot).toBeNull();
  });

  it('preserves previous cached snapshot when refresh fails offline', async () => {
    const db = createFakeDb();
    const store = createLeetCodeStore(makeDeps());
    await store.getState().sync(db, 'user-1', 'alice');
    const fetchedAt = store.getState().snapshot?.profileFetchedAt;

    const offlineStore = createLeetCodeStore(
      makeDeps({
        fetchProfile: jest.fn(async () => {
          throw new LeetCodeApiError('Offline', 'network');
        }),
      }),
    );
    await offlineStore.getState().hydrate(db, 'user-1', 'alice');
    expect(await offlineStore.getState().sync(db, 'user-1', 'alice')).toBe(false);

    expect(offlineStore.getState().status).toBe('ready');
    expect(offlineStore.getState().fromCache).toBe(true);
    expect(offlineStore.getState().errorKind).toBe('network');
    expect(offlineStore.getState().snapshot?.profileFetchedAt).toBe(fetchedAt);
  });

  it('prevents concurrent duplicate syncs (single-flight)', async () => {
    const db = createFakeDb();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const fetchProfile = jest.fn(async () => {
      await gate;
      return { matchedUser: { username: 'slow' } };
    });
    const store = createLeetCodeStore({ fetchProfile });

    const first = store.getState().sync(db, 'user-1', 'slow');
    const second = store.getState().sync(db, 'user-1', 'slow');
    release();

    const [r1, r2] = await Promise.all([first, second]);
    expect(r1).toBe(true);
    expect(r2).toBe(false);
    expect(fetchProfile).toHaveBeenCalledTimes(1);
  });

  it('discards stale in-flight sync after disconnect/clearCache or handle switch', async () => {
    const db = createFakeDb();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const store = createLeetCodeStore({
      fetchProfile: jest.fn(async () => {
        await gate;
        return { matchedUser: { username: 'OldUser' } };
      }),
    });

    const inflight = store.getState().sync(db, 'user-1', 'olduser');
    await store.getState().clearCache(db, 'user-1', 'olduser');
    release();

    expect(await inflight).toBe(false);
    expect(store.getState().snapshot).toBeNull();
    expect(store.getState().syncing).toBe(false);
    expect(db._rows.leetcode.size).toBe(0);
  });
});
