import { loadProblemCatalog, saveProblemCatalog } from '@/db/catalog';
import { createCatalogStore } from '@/store/catalog';
import type { Problem } from '@/types';
import { createFakeDb } from './helpers/fake-db';

const USER = 'user-1';

function makeProblem(overrides: Partial<Problem> & { id: string }): Problem {
  return {
    title: overrides.id.toUpperCase(),
    platform: 'leetcode',
    difficulty: 'medium',
    topics: ['Array'],
    acceptance: 50,
    estimatedMinutes: 25,
    ...overrides,
  };
}

describe('problem catalog persistence', () => {
  it('round-trips problems with position order and the premium flag', async () => {
    const db = createFakeDb();
    const problems = [
      makeProblem({ id: 'two-sum', acceptance: 58 }),
      makeProblem({ id: 'premium-problem', difficulty: 'hard', isPaidOnly: true }),
      makeProblem({ id: 'free-problem' }),
    ];

    await saveProblemCatalog(db, problems, '2027-01-01T00:00:00.000Z');
    const loaded = await loadProblemCatalog(db);

    expect(loaded.fetchedAt).toBe('2027-01-01T00:00:00.000Z');
    expect(loaded.problems.map((p) => p.id)).toEqual([
      'two-sum',
      'premium-problem',
      'free-problem',
    ]);
    expect(loaded.problems[1].isPaidOnly).toBe(true);
    // Free problems omit the flag rather than carrying a falsey value.
    expect(loaded.problems[0].isPaidOnly).toBeUndefined();
    expect(loaded.problems[2].isPaidOnly).toBeUndefined();
    expect(loaded.problems[0].topics).toEqual(['Array']);
    expect(loaded.problems[1].difficulty).toBe('hard');
  });

  it('replaces the catalog atomically — a second save drops stale rows', async () => {
    const db = createFakeDb();
    await saveProblemCatalog(
      db,
      [makeProblem({ id: 'old-a' }), makeProblem({ id: 'old-b' })],
      '2027-01-01T00:00:00.000Z',
    );
    await saveProblemCatalog(db, [makeProblem({ id: 'new-a' })], '2027-01-08T00:00:00.000Z');

    const loaded = await loadProblemCatalog(db);
    expect(loaded.problems.map((p) => p.id)).toEqual(['new-a']);
    expect(loaded.fetchedAt).toBe('2027-01-08T00:00:00.000Z');
    expect(db._rows.catalog.size).toBe(1);
  });
});

describe('catalog store', () => {
  it('hydrates saved catalog and solved slugs into state', async () => {
    const db = createFakeDb();
    await saveProblemCatalog(
      db,
      [makeProblem({ id: 'a' }), makeProblem({ id: 'b' })],
      '2027-01-01T00:00:00.000Z',
    );
    await db.runAsync(
      'INSERT OR IGNORE INTO solved_problems (user_id, slug, title, solved_at) VALUES (?, ?, ?, ?)',
      USER,
      'a',
      'A',
      '2027-01-02T00:00:00.000Z',
    );

    const store = createCatalogStore({ fetchCatalog: jest.fn() });
    await store.getState().hydrate(db, USER);

    const state = store.getState();
    expect(state.status).toBe('ready');
    expect(state.problems.map((p) => p.id)).toEqual(['a', 'b']);
    expect(state.solvedSlugs).toEqual(['a']);
    expect(state.error).toBeNull();
  });

  it('hydrates to idle when nothing is cached yet', async () => {
    const db = createFakeDb();
    const store = createCatalogStore({ fetchCatalog: jest.fn() });
    await store.getState().hydrate(db, USER);
    expect(store.getState().status).toBe('idle');
    expect(store.getState().problems).toEqual([]);
  });

  it('sync fetches, persists, and marks ready', async () => {
    const db = createFakeDb();
    const problems = [makeProblem({ id: 'x' }), makeProblem({ id: 'y', isPaidOnly: true })];
    const fetchCatalog = jest.fn(async () => problems);
    const store = createCatalogStore({ fetchCatalog });

    await expect(store.getState().sync(db, USER)).resolves.toBe(true);

    const state = store.getState();
    expect(state.status).toBe('ready');
    expect(state.syncing).toBe(false);
    expect(state.problems).toHaveLength(2);
    expect(fetchCatalog).toHaveBeenCalledTimes(1);

    const persisted = await loadProblemCatalog(db);
    expect(persisted.problems.map((p) => p.id)).toEqual(['x', 'y']);
    expect(persisted.problems[1].isPaidOnly).toBe(true);
  });

  it('keeps existing problems on a failed refresh and surfaces the error', async () => {
    const db = createFakeDb();
    await saveProblemCatalog(db, [makeProblem({ id: 'cached' })], '2027-01-01T00:00:00.000Z');
    const fetchCatalog = jest.fn(async () => {
      throw new Error('LeetCode rate limit or temporary outage. Please try again later.');
    });
    const store = createCatalogStore({ fetchCatalog });
    await store.getState().hydrate(db, USER);
    await expect(store.getState().sync(db, USER)).resolves.toBe(false);

    const state = store.getState();
    expect(state.status).toBe('ready'); // stale cache stays usable
    expect(state.syncing).toBe(false);
    expect(state.problems.map((p) => p.id)).toEqual(['cached']);
    expect(state.error).toContain('rate limit');
  });

  it('rejects an empty catalog instead of wiping the cache', async () => {
    const db = createFakeDb();
    await saveProblemCatalog(db, [makeProblem({ id: 'cached' })], '2027-01-01T00:00:00.000Z');
    const store = createCatalogStore({ fetchCatalog: jest.fn(async () => []) });
    await store.getState().hydrate(db, USER);

    await expect(store.getState().sync(db, USER)).resolves.toBe(false);
    expect(store.getState().error).toContain('empty problem list');
    expect(db._rows.catalog.size).toBe(1);
  });

  it('is single-flight: a second sync while one runs returns false', async () => {
    const db = createFakeDb();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const fetchCatalog = jest.fn(async () => {
      await gate;
      return [makeProblem({ id: 'gated' })];
    });
    const store = createCatalogStore({ fetchCatalog });

    const first = store.getState().sync(db, USER);
    expect(store.getState().syncing).toBe(true);
    await expect(store.getState().sync(db, USER)).resolves.toBe(false);
    expect(fetchCatalog).toHaveBeenCalledTimes(1);

    release();
    await expect(first).resolves.toBe(true);
    expect(store.getState().syncing).toBe(false);
  });

  it('refreshIfStale syncs when empty and skips when fresh', async () => {
    const db = createFakeDb();
    const fetchCatalog = jest.fn(async () => [makeProblem({ id: 'fresh' })]);
    const store = createCatalogStore({ fetchCatalog });

    // Empty catalog → must sync.
    await store.getState().refreshIfStale(db, USER);
    expect(fetchCatalog).toHaveBeenCalledTimes(1);

    // Just saved → fresh within the 7-day TTL → no second fetch.
    await store.getState().refreshIfStale(db, USER);
    expect(fetchCatalog).toHaveBeenCalledTimes(1);

    // Stale cache (older than the TTL) → syncs again.
    await saveProblemCatalog(db, [makeProblem({ id: 'stale' })], '2026-01-01T00:00:00.000Z');
    await store.getState().hydrate(db, USER);
    await store.getState().refreshIfStale(db, USER);
    expect(fetchCatalog).toHaveBeenCalledTimes(2);
  });
});
