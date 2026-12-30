import { CodeforcesApiError } from '@/platforms/codeforces/api';
import { createCodeforcesStore, type CodeforcesApiDeps } from '@/store/codeforces';
import { createFakeDb } from './helpers/fake-db';

function makeDeps(overrides: Partial<CodeforcesApiDeps> = {}): CodeforcesApiDeps {
  return {
    fetchUserInfo: jest.fn(async (handle) => ({
      handle: handle === 'tourist' ? 'Tourist' : handle,
      rating: 1650,
      maxRating: 1700,
      rank: 'expert',
      maxRank: 'expert',
      contribution: 5,
    })),
    fetchUserRating: jest.fn(async () => [
      {
        contestId: 1900,
        contestName: 'Round 911',
        handle: 'Tourist',
        rank: 500,
        ratingUpdateTimeSeconds: 1_700_000_000,
        oldRating: 1600,
        newRating: 1650,
      },
    ]),
    fetchUserStatus: jest.fn(async () => [
      {
        id: 10,
        creationTimeSeconds: 1_700_000_100,
        programmingLanguage: 'C++20',
        verdict: 'OK',
        problem: { contestId: 1900, index: 'A', name: 'Cover in Water', rating: 800, tags: ['dp'] },
      },
    ]),
    requestGapMs: 0,
    statusCountLimit: 100,
    ...overrides,
  };
}

describe('codeforces store', () => {
  it('syncs, persists to SQLite, and hydrates cache-first offline', async () => {
    const db = createFakeDb();
    const deps = makeDeps();
    const store1 = createCodeforcesStore(deps);

    const ok = await store1.getState().sync(db, 'user-1', 'tourist');
    expect(ok).toBe(true);
    expect(store1.getState().snapshot?.profile.handle).toBe('Tourist');
    expect(store1.getState().fromCache).toBe(false);
    expect(store1.getState().snapshot?.stats.uniqueSolvedCount).toBe(1);

    // Fresh store (simulating restart) hydrates from SQLite with no network calls.
    const deps2 = makeDeps();
    const store2 = createCodeforcesStore(deps2);
    await store2.getState().hydrate(db, 'user-1', 'tourist');

    expect(store2.getState().status).toBe('ready');
    expect(store2.getState().fromCache).toBe(true);
    expect(store2.getState().snapshot?.profile.handle).toBe('Tourist');
    expect(deps2.fetchUserInfo).not.toHaveBeenCalled();

    // Another user cannot read user-1's cached Codeforces data.
    const storeOther = createCodeforcesStore(makeDeps());
    await storeOther.getState().hydrate(db, 'user-2', 'tourist');
    expect(storeOther.getState().snapshot).toBeNull();
  });

  it('preserves previous cached snapshot when a refresh fails', async () => {
    const db = createFakeDb();
    const store = createCodeforcesStore(makeDeps());
    expect(await store.getState().sync(db, 'user-1', 'alice')).toBe(true);
    const cachedAt = store.getState().snapshot?.lastSyncedAt;

    const failingStore = createCodeforcesStore(
      makeDeps({
        fetchUserInfo: jest.fn(async () => {
          throw new CodeforcesApiError('Offline', 'network');
        }),
      }),
    );
    await failingStore.getState().hydrate(db, 'user-1', 'alice');
    const ok = await failingStore.getState().sync(db, 'user-1', 'alice');

    expect(ok).toBe(false);
    expect(failingStore.getState().status).toBe('ready');
    expect(failingStore.getState().fromCache).toBe(true);
    expect(failingStore.getState().errorKind).toBe('network');
    expect(failingStore.getState().snapshot?.lastSyncedAt).toBe(cachedAt);
  });

  it('prevents duplicate overlapping syncs (single-flight)', async () => {
    const db = createFakeDb();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const fetchUserInfo = jest.fn(async () => {
      await gate;
      return { handle: 'slowuser', rating: 1300 };
    });
    const store = createCodeforcesStore(makeDeps({ fetchUserInfo }));

    const first = store.getState().sync(db, 'user-1', 'slowuser');
    const second = store.getState().sync(db, 'user-1', 'slowuser');
    release();

    const [r1, r2] = await Promise.all([first, second]);
    expect(r1).toBe(true);
    expect(r2).toBe(false);
    expect(fetchUserInfo).toHaveBeenCalledTimes(1);
  });

  it('records profileFetchedAt and never marks ownership verified from user.info', async () => {
    const db = createFakeDb();
    const store = createCodeforcesStore(makeDeps());

    expect(await store.getState().sync(db, 'user-1', 'tourist')).toBe(true);
    const snapshot = store.getState().snapshot;
    expect(snapshot?.profileFetchedAt).toBeTruthy();
    expect('verifiedAt' in (snapshot ?? {})).toBe(false);
  });

  it('discards an older in-flight sync after disconnect/sign-out reset()', async () => {
    const db = createFakeDb();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const fetchUserInfo = jest.fn(async () => {
      await gate;
      return { handle: 'OldHandle', rating: 1500 };
    });
    const store = createCodeforcesStore(makeDeps({ fetchUserInfo }));

    const inflight = store.getState().sync(db, 'user-1', 'oldhandle');
    // User disconnects or signs out before the API response returns.
    store.getState().reset();
    release();

    const ok = await inflight;
    expect(ok).toBe(false);
    expect(store.getState().snapshot).toBeNull();
    expect(store.getState().handleKey).toBeNull();
    expect(store.getState().syncing).toBe(false);
    expect(db._rows.codeforces.size).toBe(0);
  });

  it('clears only the disconnected handle cache entry on clearCache()', async () => {
    const db = createFakeDb();
    const store = createCodeforcesStore(makeDeps());

    await store.getState().sync(db, 'user-1', 'alice');
    await store.getState().sync(db, 'user-2', 'alice');
    expect(db._rows.codeforces.size).toBe(2);

    await store.getState().clearCache(db, 'user-1', 'Alice');
    expect(store.getState().snapshot).toBeNull();
    expect(db._rows.codeforces.size).toBe(1);
    expect(db._rows.codeforces.has('user-2|alice')).toBe(true);
  });
});
