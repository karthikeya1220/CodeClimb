import type { SupabaseClient } from '@supabase/supabase-js';

import { loadProgressSnapshots, type ProgressSnapshotPayload } from '@/analytics/snapshots';
import { addChecklistTask, toggleChecklistTask } from '@/db/checklist';
import type { AppDatabase } from '@/db';
import { loadRecentFocusSessions, saveFocusSession, type FocusOutcome } from '@/db/focus';
import { saveProblemNote } from '@/db/notes';
import { loadUpsolveItems, type UpsolveItem } from '@/db/upsolve';

export interface CloudBackupSummary {
  reviewItems: number;
  focusSessions: number;
  checklistItems: number;
  snapshots: number;
  dismissed: number;
  notes: number;
  solved: number;
  settings: number;
  preflightItems: number;
}

interface BackupTable {
  table: string;
  /** Primary-key columns besides `user_id`, in table order. */
  pk: string[];
  rows: Record<string, unknown>[];
}

/** PostgREST caps unbounded selects (default `max-rows` is 1000 on hosted
 * Supabase). Page size must stay at or below that cap, or a capped page
 * looks "short" and the loop would stop early. */
const PAGE_SIZE = 500;
const UPSERT_CHUNK = 400;
const DELETE_CHUNK = 100;
const AUTO_BACKUP_INTERVAL_MS = 24 * 60 * 60 * 1000;

/** Serialises backup runs so a manual tap and the auto-refresh never interleave. */
let backupInFlight = false;

/**
 * Reads every row for the user, page by page with an explicit keyset-stable
 * order. Never rely on a single unbounded select: PostgREST truncates it and a
 * truncated restore would wipe local rows it never fetched.
 */
async function fetchTable<T extends Record<string, unknown>>(
  client: SupabaseClient,
  table: string,
  userId: string,
  orderBy: readonly string[],
): Promise<T[]> {
  const rows: T[] = [];
  let from = 0;
  for (;;) {
    let query = client.from(table).select('*').eq('user_id', userId);
    for (const column of orderBy) {
      query = query.order(column, { ascending: true });
    }
    const result = await query.range(from, from + PAGE_SIZE - 1);
    if (result.error) {
      throw new Error(result.error.message || `Could not read ${table}.`);
    }
    const page = (result.data ?? []) as unknown as T[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }
  return rows;
}

function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

function pkKey(row: Record<string, unknown>, pk: readonly string[]): string {
  return pk.map((column) => String(row[column])).join('\u0000');
}

/**
 * Mirrors the device's rows into one cloud table without ever destroying the
 * existing backup first:
 *  1. upsert the full current set (a failure here leaves the old backup intact);
 *  2. only then delete rows the device no longer has.
 * The intermediate state is a superset of old + new, which the next backup
 * converges — the opposite of delete-then-insert, where a dropped connection
 * loses everything.
 */
async function replaceTable(
  client: SupabaseClient,
  spec: BackupTable,
  userId: string,
): Promise<void> {
  const onConflict = ['user_id', ...spec.pk].join(',');
  for (const part of chunk(spec.rows, UPSERT_CHUNK)) {
    const upsert = await client.from(spec.table).upsert(part, { onConflict });
    if (upsert.error) {
      throw new Error(upsert.error.message || `Could not write ${spec.table}.`);
    }
  }
  if (spec.rows.length === 0 && spec.pk.length === 0) return;

  const existing = await fetchTable<Record<string, unknown>>(client, spec.table, userId, spec.pk);
  const fresh = new Set(spec.rows.map((row) => pkKey(row, spec.pk)));
  const stale = existing.filter((row) => !fresh.has(pkKey(row, spec.pk)));
  if (stale.length === 0) return;

  // Group by every pk column but the last so each delete stays one short,
  // indexed `.in()` filter instead of an unbounded NOT IN list.
  const last = spec.pk[spec.pk.length - 1];
  const prefix = spec.pk.slice(0, -1);
  const groups = new Map<string, Record<string, unknown>[]>();
  for (const row of stale) {
    const key = prefix.map((column) => String(row[column])).join('\u0000');
    const bucket = groups.get(key);
    if (bucket) bucket.push(row);
    else groups.set(key, [row]);
  }
  for (const bucket of groups.values()) {
    for (const part of chunk(bucket, DELETE_CHUNK)) {
      let query = client.from(spec.table).delete().eq('user_id', userId);
      for (const column of prefix) {
        query = query.eq(column, part[0][column] as string);
      }
      query = query.in(
        last,
        part.map((row) => row[last]),
      );
      const del = await query;
      if (del.error) {
        throw new Error(del.error.message || `Could not clear stale rows in ${spec.table}.`);
      }
    }
  }
}

/** When this user's cloud backup was last written, or null if never/unknown. */
export async function loadBackupMeta(
  client: SupabaseClient,
  userId: string,
): Promise<string | null> {
  try {
    const result = await client
      .from('backup_meta')
      .select('backup_at')
      .eq('user_id', userId)
      .maybeSingle();
    if (result.error) return null;
    const value = (result.data as { backup_at?: string } | null)?.backup_at;
    return typeof value === 'string' ? value : null;
  } catch {
    return null;
  }
}

/**
 * Pushes a complete copy of local feature data to the signed-in user's
 * owner-only Supabase tables. The cloud copy mirrors this device's state:
 * each table is replaced, so deleted local rows also disappear remotely.
 */
export async function backUpUserData(
  db: AppDatabase,
  userId: string,
  client: SupabaseClient,
): Promise<CloudBackupSummary> {
  if (backupInFlight) {
    throw new Error('A backup is already running.');
  }
  backupInFlight = true;
  try {
    return await runBackup(db, userId, client);
  } finally {
    backupInFlight = false;
  }
}

async function runBackup(
  db: AppDatabase,
  userId: string,
  client: SupabaseClient,
): Promise<CloudBackupSummary> {
  const nowIso = new Date().toISOString();
  const [
    upsolveItems,
    focusSessions,
    checklistRows,
    snapshots,
    settingRows,
    dismissedRows,
    noteRows,
    solvedRows,
    preflightRows,
  ] = await Promise.all([
    loadUpsolveItems(db, userId),
    loadRecentFocusSessions(db, userId, 10000),
    db.getAllAsync<{
      id: number;
      date_key: string;
      title: string;
      done: number;
      created_at: string;
    }>(
      'SELECT id, date_key, title, done, created_at FROM daily_checklist WHERE user_id = ? ORDER BY date_key ASC, id ASC',
      userId,
    ),
    loadProgressSnapshots(db, userId),
    db.getAllAsync<{ key: string; value: string; updated_at: string }>(
      'SELECT key, value, updated_at FROM settings ORDER BY key ASC',
    ),
    db.getAllAsync<{ rec_id: string; dismissed_at: string }>(
      'SELECT rec_id, dismissed_at FROM dismissed_recommendations WHERE user_id = ? ORDER BY rec_id ASC',
      userId,
    ),
    db.getAllAsync<{
      problem_key: string;
      title: string;
      note: string;
      updated_at: string;
    }>(
      'SELECT problem_key, title, note, updated_at FROM problem_notes WHERE user_id = ? ORDER BY problem_key ASC',
      userId,
    ),
    db.getAllAsync<{ slug: string; title: string; solved_at: string }>(
      'SELECT slug, title, solved_at FROM solved_problems WHERE user_id = ? ORDER BY solved_at DESC',
      userId,
    ),
    db.getAllAsync<{
      contest_id: string;
      item_key: string;
      done: number;
      updated_at: string;
    }>(
      'SELECT contest_id, item_key, done, updated_at FROM contest_preflight WHERE user_id = ? ORDER BY contest_id ASC, item_key ASC',
      userId,
    ),
  ]);

  const tables: BackupTable[] = [
    {
      table: 'upsolve_items',
      pk: ['local_id'],
      rows: upsolveItems.map((item) => ({
        user_id: userId,
        local_id: item.id,
        payload: item,
        updated_at: nowIso,
      })),
    },
    {
      table: 'focus_sessions',
      pk: ['local_id'],
      rows: focusSessions.map((session) => ({
        user_id: userId,
        local_id: session.id,
        payload: session,
        created_at: session.createdAt,
      })),
    },
    {
      table: 'daily_checklist',
      pk: ['local_id'],
      rows: checklistRows.map((row) => ({
        user_id: userId,
        local_id: row.id,
        payload: {
          id: row.id,
          dateKey: row.date_key,
          title: row.title,
          done: row.done === 1,
          createdAt: row.created_at,
        },
      })),
    },
    {
      table: 'progress_snapshots',
      pk: ['platform', 'snapshot_date'],
      rows: snapshots.map((snapshot) => ({
        user_id: userId,
        platform: snapshot.platform,
        snapshot_date: snapshot.snapshotDate,
        payload: snapshot.payload,
        captured_at: snapshot.capturedAt,
      })),
    },
    {
      table: 'user_settings',
      pk: ['key'],
      rows: settingRows.map((row) => ({
        user_id: userId,
        key: row.key,
        value: row.value,
        updated_at: row.updated_at || nowIso,
      })),
    },
    {
      table: 'dismissed_recommendations',
      pk: ['rec_id'],
      rows: dismissedRows.map((row) => ({
        user_id: userId,
        rec_id: row.rec_id,
        dismissed_at: row.dismissed_at || nowIso,
      })),
    },
    {
      table: 'problem_notes',
      pk: ['problem_key'],
      rows: noteRows.map((row) => ({
        user_id: userId,
        problem_key: row.problem_key,
        payload: {
          problemKey: row.problem_key,
          title: row.title,
          note: row.note,
          updatedAt: row.updated_at,
        },
        updated_at: row.updated_at,
      })),
    },
    {
      table: 'solved_problems',
      pk: ['slug'],
      rows: solvedRows.map((row) => ({
        user_id: userId,
        slug: row.slug,
        payload: { slug: row.slug, title: row.title, solvedAt: row.solved_at },
        solved_at: row.solved_at,
      })),
    },
    {
      table: 'contest_preflight',
      pk: ['contest_id', 'item_key'],
      rows: preflightRows.map((row) => ({
        user_id: userId,
        contest_id: row.contest_id,
        item_key: row.item_key,
        payload: { done: row.done === 1, updatedAt: row.updated_at },
        updated_at: row.updated_at,
      })),
    },
  ];

  for (const spec of tables) {
    await replaceTable(client, spec, userId);
  }

  // Stamp the backup time last: a stale or missing stamp only weakens the
  // overwrite warning, it never corrupts data.
  try {
    const meta = await client
      .from('backup_meta')
      .upsert({ user_id: userId, backup_at: nowIso }, { onConflict: 'user_id' });
    if (meta.error) throw new Error(meta.error.message);
  } catch {
    // Non-fatal: the backup itself succeeded.
  }

  return {
    reviewItems: upsolveItems.length,
    focusSessions: focusSessions.length,
    checklistItems: checklistRows.length,
    snapshots: snapshots.length,
    dismissed: dismissedRows.length,
    notes: noteRows.length,
    solved: solvedRows.length,
    settings: settingRows.length,
    preflightItems: preflightRows.length,
  };
}

/**
 * Silently refreshes an existing backup once a day, so a user who tapped
 * "Back up" once keeps a current cloud copy without manual taps. Never
 * creates the first backup — uploading data requires an explicit action.
 */
export async function maybeAutoBackup(
  db: AppDatabase,
  userId: string,
  client: SupabaseClient,
  nowMs = Date.now(),
): Promise<boolean> {
  if (backupInFlight) return false;
  try {
    const last = await loadBackupMeta(client, userId);
    if (!last) return false;
    const age = nowMs - Date.parse(last);
    if (!Number.isFinite(age) || age < AUTO_BACKUP_INTERVAL_MS) return false;
    await backUpUserData(db, userId, client);
    return true;
  } catch {
    return false;
  }
}

/**
 * Restores cloud backup tables into the local SQLite database for this user.
 * Every table is fetched in full (paginated) *before* any local row is
 * deleted, so a failed or truncated download can never wipe local data.
 * Feature tables are replaced; device-level settings are merged by key.
 */
export async function restoreUserData(
  db: AppDatabase,
  userId: string,
  client: SupabaseClient,
): Promise<CloudBackupSummary> {
  const [
    upsolveRows,
    focusRows,
    checklistRows,
    snapshotRows,
    settingRows,
    dismissedRows,
    noteRows,
    solvedRows,
    preflightRows,
  ] = await Promise.all([
    fetchTable<{ payload: UpsolveItem }>(client, 'upsolve_items', userId, ['local_id']),
    fetchTable<{
      payload: {
        title: string;
        targetMinutes: number;
        elapsedSeconds: number;
        attempts: number;
        outcome: FocusOutcome;
        laps?: { atSeconds: number; label: string }[];
        createdAt: string;
      };
    }>(client, 'focus_sessions', userId, ['local_id']),
    fetchTable<{
      payload: { dateKey: string; title: string; done: boolean; createdAt?: string };
    }>(client, 'daily_checklist', userId, ['local_id']),
    fetchTable<{
      platform: 'leetcode';
      snapshot_date: string;
      payload: ProgressSnapshotPayload;
      captured_at: string;
    }>(client, 'progress_snapshots', userId, ['platform', 'snapshot_date']),
    fetchTable<{ key: string; value: string; updated_at?: string }>(
      client,
      'user_settings',
      userId,
      ['key'],
    ),
    fetchTable<{ rec_id: string; dismissed_at?: string }>(
      client,
      'dismissed_recommendations',
      userId,
      ['rec_id'],
    ),
    fetchTable<{
      payload: { problemKey?: string; title: string; note: string; updatedAt?: string };
    }>(client, 'problem_notes', userId, ['problem_key']),
    fetchTable<{
      slug: string;
      payload: { slug: string; title: string; solvedAt: string };
      solved_at: string;
    }>(client, 'solved_problems', userId, ['slug']),
    fetchTable<{
      contest_id: string;
      item_key: string;
      payload: { done: boolean; updatedAt?: string };
      updated_at?: string;
    }>(client, 'contest_preflight', userId, ['contest_id', 'item_key']),
  ]);

  await db.withTransactionAsync(async () => {
    // SM-2 review queue.
    await db.runAsync('DELETE FROM upsolve_items WHERE user_id = ?', userId);
    for (const row of upsolveRows) {
      const item = row.payload;
      if (!item || typeof item.title !== 'string') continue;
      await db.runAsync(
        `INSERT INTO upsolve_items
          (user_id, title, difficulty, note, topic, due_date, ease_factor, interval_days, repetitions, last_reviewed_at, done, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        userId,
        item.title,
        item.difficulty ?? 'medium',
        item.note ?? null,
        item.topic ?? null,
        item.dueDate,
        item.easeFactor ?? 2.5,
        item.intervalDays ?? 1,
        item.repetitions ?? 0,
        item.lastReviewedAt ?? null,
        item.done ? 1 : 0,
        item.createdAt ?? new Date().toISOString(),
      );
    }

    // Focus sessions (with attempt laps).
    await db.runAsync('DELETE FROM focus_sessions WHERE user_id = ?', userId);
    for (const row of focusRows) {
      const session = row.payload;
      if (!session || typeof session.title !== 'string') continue;
      await saveFocusSession(db, userId, {
        title: session.title,
        targetMinutes: session.targetMinutes,
        elapsedSeconds: session.elapsedSeconds,
        attempts: session.attempts,
        outcome: session.outcome,
        laps: session.laps ?? [],
        createdAt: session.createdAt,
      });
    }

    // Daily checklist (original creation timestamps preserved).
    await db.runAsync('DELETE FROM daily_checklist WHERE user_id = ?', userId);
    for (const row of checklistRows) {
      const item = row.payload;
      if (!item || typeof item.title !== 'string' || !item.dateKey) continue;
      const created = await addChecklistTask(db, userId, item.dateKey, item.title, item.createdAt);
      if (item.done) {
        await toggleChecklistTask(db, userId, created.id, true);
      }
    }

    // Progress snapshots.
    await db.runAsync('DELETE FROM progress_snapshots WHERE user_id = ?', userId);
    for (const row of snapshotRows) {
      if (!row.snapshot_date || !row.platform) continue;
      await db.runAsync(
        `INSERT INTO progress_snapshots (user_id, platform, snapshot_date, payload, captured_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(user_id, platform, snapshot_date) DO UPDATE SET
           payload = excluded.payload,
           captured_at = excluded.captured_at`,
        userId,
        row.platform,
        row.snapshot_date,
        JSON.stringify(row.payload ?? {}),
        row.captured_at ?? new Date().toISOString(),
      );
    }

    // Dismissed recommendations (original dismissal timestamps preserved).
    await db.runAsync('DELETE FROM dismissed_recommendations WHERE user_id = ?', userId);
    for (const row of dismissedRows) {
      if (!row.rec_id) continue;
      await db.runAsync(
        `INSERT INTO dismissed_recommendations (user_id, rec_id, dismissed_at)
         VALUES (?, ?, ?)
         ON CONFLICT(user_id, rec_id) DO UPDATE SET dismissed_at = excluded.dismissed_at`,
        userId,
        row.rec_id,
        row.dismissed_at ?? new Date().toISOString(),
      );
    }

    // Problem notes (original updated_at preserved).
    await db.runAsync('DELETE FROM problem_notes WHERE user_id = ?', userId);
    for (const row of noteRows) {
      const note = row.payload;
      if (!note || typeof note.title !== 'string') continue;
      await saveProblemNote(db, userId, note.title, note.note ?? '', note.updatedAt);
    }

    // Locally recorded solved problems.
    await db.runAsync('DELETE FROM solved_problems WHERE user_id = ?', userId);
    for (const row of solvedRows) {
      const payload = row.payload;
      if (!payload || typeof payload.slug !== 'string') continue;
      await db.runAsync(
        'INSERT OR IGNORE INTO solved_problems (user_id, slug, title, solved_at) VALUES (?, ?, ?, ?)',
        userId,
        payload.slug,
        payload.title ?? payload.slug,
        payload.solvedAt ?? row.solved_at ?? new Date().toISOString(),
      );
    }

    // Contest pre-flight checklists.
    await db.runAsync('DELETE FROM contest_preflight WHERE user_id = ?', userId);
    for (const row of preflightRows) {
      if (!row.contest_id || !row.item_key) continue;
      await db.runAsync(
        `INSERT INTO contest_preflight (user_id, contest_id, item_key, done, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(user_id, contest_id, item_key) DO UPDATE SET
           done = excluded.done,
           updated_at = excluded.updated_at`,
        userId,
        row.contest_id,
        row.item_key,
        row.payload?.done ? 1 : 0,
        row.payload?.updatedAt ?? row.updated_at ?? new Date().toISOString(),
      );
    }

    // Settings merge by key.
    for (const row of settingRows) {
      if (!row.key) continue;
      await db.runAsync(
        `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        row.key,
        row.value ?? '',
        row.updated_at ?? new Date().toISOString(),
      );
    }
  });

  return {
    reviewItems: upsolveRows.length,
    focusSessions: focusRows.length,
    checklistItems: checklistRows.length,
    snapshots: snapshotRows.length,
    dismissed: dismissedRows.length,
    notes: noteRows.length,
    solved: solvedRows.length,
    settings: settingRows.length,
    preflightItems: preflightRows.length,
  };
}
