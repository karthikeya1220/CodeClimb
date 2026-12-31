import type { ContestSnapshot } from '@/platforms/contests/types';
import { classifyContestFetchError, createContestsStore } from '@/store/contests';
import { createFakeDb } from './helpers/fake-db';

function makeSnapshot(name: string): ContestSnapshot {
  return {
    platform: 'leetcode',
    source: 'unofficial_graphql',
    contests: [
      {
        id: 'weekly-contest-500',
        platform: 'leetcode',
        name,
        startAtUtc: '2027-01-10T12:00:00.000Z',
        endAtUtc: '2027-01-10T13:30:00.000Z',
        durationSeconds: 5400,
        url: 'https://leetcode.com/contest/weekly-contest-500/',
        source: 'unofficial_graphql',
        fetchedAt: '2026-12-30T10:00:00.000Z',
      },
    ],
    fetchedAt: '2026-12-30T10:00:00.000Z',
  };
}

describe('contests store (LeetCode-only)', () => {
  it('hydrates cache-first and preserves previous snapshot when refresh fails', async () => {
    const db = createFakeDb();
    const store1 = createContestsStore({
      leetcode: jest.fn(async () => makeSnapshot('Cached Weekly 500')),
    });
    await store1.getState().refreshAll(db);

    const store2 = createContestsStore({
      leetcode: jest.fn(async () => {
        throw new Error('Offline');
      }),
    });
    await store2.getState().hydrate(db);
    expect(store2.getState().platforms.leetcode.fromCache).toBe(true);
    expect(store2.getState().platforms.leetcode.lastFetchStatus).toBe('cached');
    expect(store2.getState().platforms.leetcode.snapshot?.contests[0].name).toBe(
      'Cached Weekly 500',
    );

    await store2.getState().refreshPlatform(db, 'leetcode');
    expect(store2.getState().platforms.leetcode.error).toBe('Offline');
    expect(store2.getState().platforms.leetcode.lastFetchStatus).toBe('error');
    expect(store2.getState().platforms.leetcode.fromCache).toBe(true);
    expect(store2.getState().platforms.leetcode.snapshot?.contests[0].name).toBe(
      'Cached Weekly 500',
    );
  });

  it('classifies ok, timeout, malformed, and generic errors explicitly', async () => {
    expect(classifyContestFetchError(new Error('LeetCode contests request timed out.'))).toBe(
      'timeout',
    );
    expect(classifyContestFetchError(new Error('Malformed LeetCode contest response.'))).toBe(
      'malformed',
    );
    expect(classifyContestFetchError(new Error('Network down'))).toBe('error');

    const db = createFakeDb();
    const okStore = createContestsStore({
      leetcode: jest.fn(async () => ({
        platform: 'leetcode' as const,
        source: 'unofficial_graphql' as const,
        contests: [],
        fetchedAt: '2026-12-30T10:00:00.000Z',
      })),
    });
    await okStore.getState().refreshPlatform(db, 'leetcode');
    expect(okStore.getState().platforms.leetcode.lastFetchStatus).toBe('ok');
    expect(okStore.getState().platforms.leetcode.snapshot?.contests).toEqual([]);

    const timeoutStore = createContestsStore({
      leetcode: jest.fn(async () => {
        throw new Error('LeetCode contests request timed out.');
      }),
    });
    await timeoutStore.getState().refreshPlatform(db, 'leetcode');
    expect(timeoutStore.getState().platforms.leetcode.lastFetchStatus).toBe('timeout');

    const malformedStore = createContestsStore({
      leetcode: jest.fn(async () => {
        throw new Error('Malformed LeetCode contest response.');
      }),
    });
    await malformedStore.getState().refreshPlatform(db, 'leetcode');
    expect(malformedStore.getState().platforms.leetcode.lastFetchStatus).toBe('malformed');
  });

  it('prevents duplicate concurrent refreshes', async () => {
    const db = createFakeDb();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const leetcode = jest.fn(async () => {
      await gate;
      return makeSnapshot('Weekly 500');
    });
    const store = createContestsStore({ leetcode });

    const p1 = store.getState().refreshPlatform(db, 'leetcode');
    const p2 = store.getState().refreshPlatform(db, 'leetcode');
    release();

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toBe(true);
    expect(r2).toBe(false);
    expect(leetcode).toHaveBeenCalledTimes(1);
  });
});
