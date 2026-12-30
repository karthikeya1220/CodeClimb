import { createCodeChefStore } from '@/store/codechef';
import { createFakeDb } from './helpers/fake-db';

describe('codechef store', () => {
  it('saves manual stats to SQLite, hydrates cache-first, and isolates per user', async () => {
    const db = createFakeDb();
    const store1 = createCodeChefStore();

    expect(
      await store1.getState().saveManualStats(db, 'user-1', 'Alice_CC', {
        rating: 1650,
        stars: 3,
        totalSolved: 120,
      }),
    ).toBe(true);
    expect(store1.getState().snapshot?.ownershipVerified).toBe(false);
    expect(store1.getState().snapshot?.source).toBe('manual');
    expect(store1.getState().fromCache).toBe(false);

    const store2 = createCodeChefStore();
    await store2.getState().hydrate(db, 'user-1', 'alice_cc');
    expect(store2.getState().status).toBe('ready');
    expect(store2.getState().fromCache).toBe(true);
    expect(store2.getState().snapshot?.rating).toBe(1650);

    const otherUser = createCodeChefStore();
    await otherUser.getState().hydrate(db, 'user-2', 'alice_cc');
    expect(otherUser.getState().snapshot).toBeNull();
  });

  it('preserves cached manual stats when sync reports unavailable', async () => {
    const db = createFakeDb();
    const store = createCodeChefStore();

    await store.getState().saveManualStats(db, 'user-1', 'alice', { rating: 1500, stars: 2 });
    const savedAt = store.getState().snapshot?.lastUpdatedAt;

    expect(await store.getState().sync(db, 'user-1', 'alice')).toBe(false);
    expect(store.getState().errorKind).toBe('unavailable');
    expect(store.getState().status).toBe('ready');
    expect(store.getState().snapshot?.lastUpdatedAt).toBe(savedAt);
  });

  it('rejects invalid manual stats without overwriting cached data', async () => {
    const db = createFakeDb();
    const store = createCodeChefStore();

    await store.getState().saveManualStats(db, 'user-1', 'alice', { rating: 1600, stars: 3 });
    expect(await store.getState().saveManualStats(db, 'user-1', 'alice', { stars: 99 })).toBe(
      false,
    );
    expect(store.getState().errorKind).toBe('validation_error');
    expect(store.getState().snapshot?.stars).toBe(3);
  });

  it('clears cache on disconnect and resets memory on sign-out', async () => {
    const db = createFakeDb();
    const store = createCodeChefStore();

    await store.getState().saveManualStats(db, 'user-1', 'alice', { rating: 1600 });
    await store.getState().clearCache(db, 'user-1', 'alice');

    expect(store.getState().snapshot).toBeNull();
    expect(db._rows.codechef.size).toBe(0);

    await store.getState().saveManualStats(db, 'user-1', 'alice', { rating: 1600 });
    store.getState().reset();
    expect(store.getState().snapshot).toBeNull();
    expect(db._rows.codechef.size).toBe(1);
  });
});
