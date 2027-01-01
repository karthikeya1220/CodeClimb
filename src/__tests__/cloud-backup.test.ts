import type { SupabaseClient } from '@supabase/supabase-js';

import { recordProgressSnapshot } from '@/analytics/snapshots';
import { backUpUserData, loadBackupMeta, maybeAutoBackup, restoreUserData } from '@/cloud/backup';
import { addChecklistTask, toggleChecklistTask } from '@/db/checklist';
import { loadFocusAttemptsByTitle, saveFocusSession } from '@/db/focus';
import { loadProblemNote, saveProblemNote } from '@/db/notes';
import { togglePreflightItem } from '@/db/preflight';
import { addUpsolveItem, dismissRec, loadDismissedRecs, loadUpsolveItems } from '@/db/upsolve';
import { createFakeDb } from './helpers/fake-db';

interface CloudError {
  message: string;
}

type Row = Record<string, unknown>;

interface FakeCloudOptions {
  /**
   * PostgREST `db-max-rows` cap: every select returns at most this many rows,
   * no matter how large a window was requested. Models the truncation that
   * made unbounded restores lose data.
   */
  maxRows?: number;
  /** `"table:op"` pairs (e.g. `upsolve_items:upsert`) that reject with an error. */
  fail?: string[];
}

/**
 * A small but honest Supabase fake: primary-key upserts, chained
 * filters/orders/ranges, a max-rows response cap, and injectable failures —
 * the behaviours the real client has that a plain array stub does not.
 */
function createFakeCloud(options: FakeCloudOptions = {}): {
  client: SupabaseClient;
  tables: Map<string, Row[]>;
  fail: Set<string>;
} {
  const tables = new Map<string, Row[]>();
  const fail = new Set(options.fail ?? []);
  const maxRows = options.maxRows ?? Number.POSITIVE_INFINITY;

  const rowsOf = (table: string): Row[] => {
    let list = tables.get(table);
    if (!list) {
      list = [];
      tables.set(table, list);
    }
    return list;
  };

  const client = {
    from(table: string) {
      const make = (op: 'select' | 'upsert' | 'insert' | 'delete') => {
        const predicates: ((row: Row) => boolean)[] = [];
        const orders: { col: string; asc: boolean }[] = [];
        let span: [number, number] | null = null;
        let chunks: Row[] = [];
        let onConflict: string[] = [];

        const run = async (): Promise<{ data: unknown; error: CloudError | null }> => {
          if (fail.has(`${table}:${op}`)) {
            return { data: null, error: { message: `fake ${op} failure on ${table}` } };
          }
          const list = rowsOf(table);
          const matches = (row: Row) => predicates.every((p) => p(row));

          if (op === 'select') {
            let out = list.filter(matches);
            if (orders.length > 0) {
              out = [...out].sort((a, b) => {
                for (const { col, asc } of orders) {
                  const av = String(a[col]);
                  const bv = String(b[col]);
                  if (av === bv) continue;
                  const cmp = av < bv ? -1 : 1;
                  return asc ? cmp : -cmp;
                }
                return 0;
              });
            }
            const start = span ? span[0] : 0;
            const requested = span ? span[1] - span[0] + 1 : maxRows;
            const take = Math.min(requested, maxRows);
            return { data: out.slice(start, start + take).map((row) => ({ ...row })), error: null };
          }

          if (op === 'delete') {
            tables.set(
              table,
              list.filter((row) => !matches(row)),
            );
            return { data: null, error: null };
          }

          for (const chunk of chunks) {
            const copy = { ...chunk };
            if (op === 'upsert' && onConflict.length > 0) {
              const idx = list.findIndex((row) =>
                onConflict.every((col) => row[col] === copy[col]),
              );
              if (idx >= 0) {
                list[idx] = { ...list[idx], ...copy };
                continue;
              }
            }
            list.push(copy);
          }
          return { data: null, error: null };
        };

        const api = {
          eq(column: string, value: unknown) {
            predicates.push((row) => row[column] === value);
            return api;
          },
          in(column: string, values: unknown[]) {
            predicates.push((row) => values.includes(row[column]));
            return api;
          },
          order(column: string, opts?: { ascending?: boolean }) {
            orders.push({ col: column, asc: opts?.ascending ?? true });
            return api;
          },
          range(from: number, to: number) {
            span = [from, to];
            return api;
          },
          upsert(input: Row | Row[], opts?: { onConflict?: string }) {
            chunks = Array.isArray(input) ? input : [input];
            onConflict = (opts?.onConflict ?? '').split(',').filter(Boolean);
            return api;
          },
          insert(input: Row | Row[]) {
            chunks = Array.isArray(input) ? input : [input];
            return api;
          },
          async maybeSingle() {
            const result = await run();
            if (result.error) return { data: null, error: result.error };
            const rows = result.data as Row[];
            return { data: rows[0] ?? null, error: null };
          },
          then(
            onFulfilled: (value: unknown) => unknown,
            onRejected?: (reason: unknown) => unknown,
          ) {
            return run().then(onFulfilled, onRejected);
          },
        };
        return api;
      };

      return {
        select: () => make('select'),
        upsert: (input: Row | Row[], opts?: { onConflict?: string }) =>
          make('upsert').upsert(input, opts),
        insert: (input: Row | Row[]) => make('insert').insert(input),
        delete: () => make('delete'),
      };
    },
  } as unknown as SupabaseClient;

  return { client, tables, fail };
}

const USER = '11111111-1111-1111-1111-111111111111';

async function seedLocal(db: ReturnType<typeof createFakeDb>) {
  await addUpsolveItem(
    db,
    USER,
    { title: 'Two Sum', difficulty: 'easy', topic: 'Array', dueInDays: 1 },
    Date.parse('2026-12-31T10:00:00.000Z'),
  );
  await saveFocusSession(db, USER, {
    title: 'Two Sum',
    targetMinutes: 25,
    elapsedSeconds: 600,
    attempts: 1,
    outcome: 'upsolve',
    laps: [{ atSeconds: 120, label: 'WA' }],
    createdAt: '2026-12-30T10:00:00.000Z',
  });
  const task = await addChecklistTask(
    db,
    USER,
    '2026-12-31',
    'Solve 1 Medium',
    '2026-12-31T08:00:00.000Z',
  );
  await toggleChecklistTask(db, USER, task.id, true);
  await recordProgressSnapshot(
    db,
    USER,
    'leetcode',
    { totalSolved: 120, rating: 1700, contests: 8 },
    Date.parse('2026-12-31T12:00:00.000Z'),
  );
  await dismissRec(db, USER, 'lc-prog-medium');
  await saveProblemNote(db, USER, 'Two Sum', 'Hash map once.');
  await togglePreflightItem(db, USER, 'lc-weekly-1', 'water', true);
  await db.runAsync(
    'INSERT OR IGNORE INTO solved_problems (user_id, slug, title, solved_at) VALUES (?, ?, ?, ?)',
    USER,
    'two-sum',
    'Two Sum',
    '2026-12-30T10:00:00.000Z',
  );
  await db.runAsync(
    'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)',
    'dailyGoal',
    '4',
    '2026-12-31T00:00:00.000Z',
  );
}

describe('Cloud backup of feature data', () => {
  it('pushes local feature data and restores it into a clean database', async () => {
    const sourceDb = createFakeDb();
    const { client, tables } = createFakeCloud();
    await seedLocal(sourceDb);

    const pushed = await backUpUserData(sourceDb, USER, client);
    expect(pushed).toMatchObject({
      reviewItems: 1,
      focusSessions: 1,
      checklistItems: 1,
      snapshots: 1,
      dismissed: 1,
      notes: 1,
      solved: 1,
      settings: 1,
      preflightItems: 1,
    });
    expect(tables.get('upsolve_items')?.[0]?.user_id).toBe(USER);

    const targetDb = createFakeDb();
    const restored = await restoreUserData(targetDb, USER, client);
    expect(restored.reviewItems).toBe(1);
    expect(restored.focusSessions).toBe(1);

    const items = await loadUpsolveItems(targetDb, USER);
    expect(items[0]).toMatchObject({ title: 'Two Sum', topic: 'Array' });
    expect(items[0].dueDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    const attempts = await loadFocusAttemptsByTitle(targetDb, USER, 'two sum');
    expect(attempts[0]).toMatchObject({
      title: 'Two Sum',
      elapsedSeconds: 600,
      laps: [{ atSeconds: 120, label: 'WA' }],
    });
    expect((await loadProblemNote(targetDb, USER, 'Two Sum'))?.note).toBe('Hash map once.');
    expect(await loadDismissedRecs(targetDb, USER)).toEqual(['lc-prog-medium']);
    expect(targetDb._rows.checklist.at(0)?.done).toBe(1);
    expect(targetDb._rows.snapshots.size).toBe(1);
    expect(targetDb._rows.solved.size).toBe(1);
    expect(targetDb._rows.settings.get('dailyGoal')?.value).toBe('4');
    expect(targetDb._rows.preflight.get(`${USER}|lc-weekly-1|water`)?.done).toBe(1);
  });

  it('replaces the previous cloud copy so deleted local rows are removed', async () => {
    const db = createFakeDb();
    const { client, tables } = createFakeCloud();
    await seedLocal(db);

    await backUpUserData(db, USER, client);
    await db.runAsync('DELETE FROM upsolve_items WHERE user_id = ?', USER);
    await backUpUserData(db, USER, client);

    expect(tables.get('upsolve_items')).toEqual([]);
    expect(tables.get('focus_sessions')).toHaveLength(1);
    expect(tables.get('upsolve_items')?.filter((row) => row.user_id !== USER)).toHaveLength(0);
  });

  it('pages through cloud tables past the max-rows cap instead of truncating the restore', async () => {
    // 600 rows behind a 500-row response cap: a single unbounded read would
    // see only the first 500 and the old delete-then-insert restore would
    // silently drop the other 100 local rows.
    const TOTAL = 600;
    const CAP = 500;
    const { client, tables } = createFakeCloud({ maxRows: CAP });
    tables.set(
      'upsolve_items',
      Array.from({ length: TOTAL }, (_, i) => ({
        user_id: USER,
        local_id: i + 1,
        payload: {
          title: `Problem ${i + 1}`,
          difficulty: 'medium',
          dueDate: '2026-12-31',
          done: false,
          createdAt: '2026-12-01T00:00:00.000Z',
        },
        updated_at: '2026-12-01T00:00:00.000Z',
      })),
    );

    const targetDb = createFakeDb();
    for (let i = 0; i < TOTAL; i += 1) {
      await addUpsolveItem(
        targetDb,
        USER,
        { title: `Problem ${i + 1}`, difficulty: 'medium', dueInDays: 1 },
        Date.parse('2026-12-31T10:00:00.000Z'),
      );
    }

    const restored = await restoreUserData(targetDb, USER, client);
    expect(restored.reviewItems).toBe(TOTAL);
    const items = await loadUpsolveItems(targetDb, USER);
    expect(items).toHaveLength(TOTAL);
    expect(items.some((item) => item.title === `Problem ${TOTAL}`)).toBe(true);
  });

  it('keeps the previous cloud copy when the backup fails before finishing', async () => {
    const db = createFakeDb();
    const { client, tables } = createFakeCloud();
    await seedLocal(db);
    await backUpUserData(db, USER, client);
    expect(tables.get('upsolve_items')).toHaveLength(1);

    // Local data is now empty; a delete-then-insert backup would wipe the
    // cloud copy first and then fail, losing everything. Upsert-then-delete
    // must leave the old copy untouched when the stale-row delete fails.
    await db.runAsync('DELETE FROM upsolve_items WHERE user_id = ?', USER);
    const failing = createFakeCloud({ fail: ['upsolve_items:delete'] });
    failing.tables.set('upsolve_items', tables.get('upsolve_items') ?? []);

    await expect(backUpUserData(db, USER, failing.client)).rejects.toThrow(
      'fake delete failure on upsolve_items',
    );
    expect(failing.tables.get('upsolve_items')).toHaveLength(1);
  });

  it('records backup_meta so other devices can warn before overwriting', async () => {
    const db = createFakeDb();
    const { client, tables } = createFakeCloud();
    await seedLocal(db);

    expect(await loadBackupMeta(client, USER)).toBeNull();
    await backUpUserData(db, USER, client);
    const stamped = await loadBackupMeta(client, USER);
    expect(stamped).toEqual(expect.any(String));
    expect(tables.get('backup_meta')?.[0]?.user_id).toBe(USER);
  });

  it('auto-backs-up only an existing, stale backup', async () => {
    const db = createFakeDb();
    await seedLocal(db);

    // Never created a backup: uploading needs an explicit first tap.
    const fresh = createFakeCloud();
    expect(await maybeAutoBackup(db, USER, fresh.client)).toBe(false);
    expect(fresh.tables.get('upsolve_items')).toBeUndefined();

    // Backup exists but is recent: leave it alone.
    const recent = createFakeCloud();
    recent.tables.set('backup_meta', [
      { user_id: USER, backup_at: new Date(Date.now() - 60 * 60 * 1000).toISOString() },
    ]);
    expect(await maybeAutoBackup(db, USER, recent.client)).toBe(false);
    expect(recent.tables.get('upsolve_items')).toBeUndefined();

    // Backup exists and is older than a day: refresh it.
    const stale = createFakeCloud();
    stale.tables.set('backup_meta', [
      { user_id: USER, backup_at: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString() },
    ]);
    expect(await maybeAutoBackup(db, USER, stale.client)).toBe(true);
    expect(stale.tables.get('upsolve_items')).toHaveLength(1);
    const refreshed = await loadBackupMeta(stale.client, USER);
    expect(Date.parse(String(refreshed))).toBeGreaterThan(Date.now() - 60 * 1000);
  });

  it('restores original timestamps instead of stamping everything as now', async () => {
    const sourceDb = createFakeDb();
    await seedLocal(sourceDb);
    // Pin timestamps that are visibly not "now".
    sourceDb._rows.dismissed.set(`${USER}|lc-prog-medium`, '2026-01-02T03:04:05.000Z');
    await saveProblemNote(sourceDb, USER, 'Dated Note', 'kept.', '2026-02-03T04:05:06.000Z');

    const { client } = createFakeCloud();
    await backUpUserData(sourceDb, USER, client);

    const targetDb = createFakeDb();
    await restoreUserData(targetDb, USER, client);

    expect(targetDb._rows.dismissed.get(`${USER}|lc-prog-medium`)).toBe('2026-01-02T03:04:05.000Z');
    expect(targetDb._rows.notes.get(`${USER}|dated note`)?.updated_at).toBe(
      '2026-02-03T04:05:06.000Z',
    );
    expect(targetDb._rows.checklist.at(0)?.created_at).toBe('2026-12-31T08:00:00.000Z');
    expect(targetDb._rows.settings.get('dailyGoal')?.updated_at).toBe('2026-12-31T00:00:00.000Z');
  });
});
