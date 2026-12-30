import type { ContestSnapshot } from '@/platforms/contests/types';
import { createContestsStore } from '@/store/contests';
import { createFakeDb } from './helpers/fake-db';

function makeSnapshot(platform: ContestSnapshot['platform'], name: string): ContestSnapshot {
  return {
    platform,
    source:
      platform === 'codeforces'
        ? 'official_api'
        : platform === 'leetcode'
          ? 'unofficial_graphql'
          : 'unofficial_json',
    contests: [
      {
        id: `${platform}-1`,
        platform,
        name,
        startAtUtc: '2027-01-10T12:00:00.000Z',
        endAtUtc: '2027-01-10T14:00:00.000Z',
        durationSeconds: 7200,
        url: null,
        source:
          platform === 'codeforces'
            ? 'official_api'
            : platform === 'leetcode'
              ? 'unofficial_graphql'
              : 'unofficial_json',
        fetchedAt: '2026-12-30T10:00:00.000Z',
      },
    ],
    fetchedAt: '2026-12-30T10:00:00.000Z',
  };
}

describe('contests store', () => {
  it('fetches platforms independently so one failure does not break the others', async () => {
    const db = createFakeDb();
    const store = createContestsStore({
      codeforces: jest.fn(async () => makeSnapshot('codeforces', 'Hello 2027')),
      leetcode: jest.fn(async () => {
        throw new Error('LeetCode outage');
      }),
      codechef: jest.fn(async () => makeSnapshot('codechef', 'Starters 272')),
    });

    await store.getState().refreshAll(db);

    expect(store.getState().platforms.codeforces.snapshot?.contests[0].name).toBe('Hello 2027');
    expect(store.getState().platforms.codeforces.error).toBeNull();
    expect(store.getState().platforms.leetcode.snapshot).toBeNull();
    expect(store.getState().platforms.leetcode.error).toBe('LeetCode outage');
    expect(store.getState().platforms.codechef.snapshot?.contests[0].name).toBe('Starters 272');
  });

  it('hydrates cache-first and preserves previous snapshot when refresh fails', async () => {
    const db = createFakeDb();
    const store1 = createContestsStore({
      codeforces: jest.fn(async () => makeSnapshot('codeforces', 'Cached CF')),
      leetcode: jest.fn(async () => makeSnapshot('leetcode', 'Cached LC')),
      codechef: jest.fn(async () => makeSnapshot('codechef', 'Cached CC')),
    });
    await store1.getState().refreshAll(db);

    const store2 = createContestsStore({
      codeforces: jest.fn(async () => {
        throw new Error('Offline');
      }),
      leetcode: jest.fn(async () => makeSnapshot('leetcode', 'Cached LC')),
      codechef: jest.fn(async () => makeSnapshot('codechef', 'Cached CC')),
    });
    await store2.getState().hydrate(db);
    expect(store2.getState().platforms.codeforces.fromCache).toBe(true);
    expect(store2.getState().platforms.codeforces.snapshot?.contests[0].name).toBe('Cached CF');

    await store2.getState().refreshPlatform(db, 'codeforces');
    expect(store2.getState().platforms.codeforces.error).toBe('Offline');
    expect(store2.getState().platforms.codeforces.fromCache).toBe(true);
    expect(store2.getState().platforms.codeforces.snapshot?.contests[0].name).toBe('Cached CF');
  });

  it('prevents duplicate concurrent refreshes per platform', async () => {
    const db = createFakeDb();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const codeforces = jest.fn(async () => {
      await gate;
      return makeSnapshot('codeforces', 'CF');
    });
    const store = createContestsStore({
      codeforces,
      leetcode: jest.fn(async () => makeSnapshot('leetcode', 'LC')),
      codechef: jest.fn(async () => makeSnapshot('codechef', 'CC')),
    });

    const p1 = store.getState().refreshPlatform(db, 'codeforces');
    const p2 = store.getState().refreshPlatform(db, 'codeforces');
    release();

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toBe(true);
    expect(r2).toBe(false);
    expect(codeforces).toHaveBeenCalledTimes(1);
  });
});
