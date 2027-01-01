import type { AppDatabase } from '@/db';

import type { PendingOp, PendingOpKind, PendingOpStatus } from '@/types';

/**
 * The offline write queue.
 *
 * When a write fails because the request never reached the server
 * (`RemoteError.network === true`), the edit is recorded here and retried when
 * connectivity returns. Server-side rejections are NOT queued — they surface
 * to the user immediately.
 */

interface PendingOpRow {
  id: number;
  user_id: string;
  kind: string;
  payload: string;
  base_updated_at: string | null;
  status: string;
  error: string | null;
  attempts?: number;
  next_attempt_at?: string | null;
  created_at: string;
}

/** First retry waits 30s; each later failure doubles the wait, capped at 30 min. */
export const RETRY_BACKOFF_BASE_MS = 30_000;
export const RETRY_BACKOFF_MAX_MS = 30 * 60_000;

/** Delay before automatic retry number `attempts` (1-based). */
export function retryBackoffMs(attempts: number): number {
  const safe = Math.max(1, Math.floor(attempts));
  return Math.min(RETRY_BACKOFF_MAX_MS, RETRY_BACKOFF_BASE_MS * 2 ** (safe - 1));
}

function toOp(row: PendingOpRow): PendingOp {
  return {
    id: row.id,
    userId: row.user_id,
    kind: row.kind as PendingOpKind,
    payload: row.payload,
    baseUpdatedAt: row.base_updated_at,
    status: row.status as PendingOpStatus,
    error: row.error,
    attempts: typeof row.attempts === 'number' ? row.attempts : 0,
    nextAttemptAt: row.next_attempt_at ?? null,
    createdAt: row.created_at,
  };
}

/** True when an op may be processed now (pending immediately; failed after backoff). */
export function isOpReady(op: PendingOp, nowMs = Date.now()): boolean {
  if (op.status === 'synced') return false;
  if (op.status === 'pending') return true;
  if (!op.nextAttemptAt) return true;
  const retryAt = Date.parse(op.nextAttemptAt);
  return !Number.isFinite(retryAt) || retryAt <= nowMs;
}

/** Records a new offline edit; always starts as `pending`. */
export async function enqueueOp(
  db: AppDatabase,
  op: {
    userId: string;
    kind: PendingOpKind;
    payload: unknown;
    baseUpdatedAt?: string | null;
  },
): Promise<PendingOp> {
  const result = await db.runAsync(
    `INSERT INTO pending_ops (user_id, kind, payload, base_updated_at, status, error)
     VALUES (?, ?, ?, ?, 'pending', NULL)`,
    op.userId,
    op.kind,
    JSON.stringify(op.payload),
    op.baseUpdatedAt ?? null,
  );
  const row = await db.getFirstAsync<PendingOpRow>(
    'SELECT * FROM pending_ops WHERE id = ?',
    result.lastInsertRowId,
  );
  return toOp(row!);
}

/** All queued ops for a user in submission order (oldest first). */
export async function listOps(
  db: AppDatabase,
  userId: string,
  status?: PendingOpStatus,
): Promise<PendingOp[]> {
  const rows = status
    ? await db.getAllAsync<PendingOpRow>(
        'SELECT * FROM pending_ops WHERE user_id = ? AND status = ? ORDER BY id ASC',
        userId,
        status,
      )
    : await db.getAllAsync<PendingOpRow>(
        'SELECT * FROM pending_ops WHERE user_id = ? ORDER BY id ASC',
        userId,
      );
  return rows.map(toOp);
}

/** Counts queued (pending + failed) ops — used for the "changes waiting" badge. */
export async function countUnsyncedOps(db: AppDatabase, userId: string): Promise<number> {
  const row = await db.getFirstAsync<{ n: number }>(
    "SELECT COUNT(*) AS n FROM pending_ops WHERE user_id = ? AND status IN ('pending', 'failed')",
    userId,
  );
  return row?.n ?? 0;
}

/** Marks an op synced (its effect is now on the server). */
export async function markSynced(db: AppDatabase, opId: number): Promise<void> {
  await db.runAsync("UPDATE pending_ops SET status = 'synced', error = NULL WHERE id = ?", opId);
}

/**
 * Marks an op failed with the reason and schedules the next automatic retry.
 * The error string is kept and surfaced in the UI — sync failures are never
 * silently swallowed.
 */
export async function markFailed(
  db: AppDatabase,
  opId: number,
  error: string,
  options: { attempts: number; nextAttemptAt: string | null },
): Promise<void> {
  await db.runAsync(
    "UPDATE pending_ops SET status = 'failed', error = ?, attempts = ?, next_attempt_at = ? WHERE id = ?",
    error,
    options.attempts,
    options.nextAttemptAt,
    opId,
  );
}

/**
 * Re-queues every failed op so the next flush retries them immediately (the
 * user pressed Retry sync). Resets backoff, but keeps the attempt history
 * cleared so an explicit retry starts fresh.
 */
export async function retryFailedOps(db: AppDatabase, userId: string): Promise<void> {
  await db.runAsync(
    "UPDATE pending_ops SET status = 'pending', error = NULL, attempts = 0, next_attempt_at = NULL WHERE user_id = ? AND status = 'failed'",
    userId,
  );
}

/**
 * Drops failed ops the user chose to discard (e.g. a conflict where the server
 * already has newer data). Failed ops are otherwise retained for the UI badge.
 */
export async function discardFailedOps(db: AppDatabase, userId: string): Promise<void> {
  await db.runAsync('DELETE FROM pending_ops WHERE user_id = ? AND status = ?', userId, 'failed');
}

/** Drops synced ops (keeps the table small); failed ops are retained. */
export async function pruneSyncedOps(db: AppDatabase, userId: string): Promise<void> {
  await db.runAsync("DELETE FROM pending_ops WHERE user_id = ? AND status = 'synced'", userId);
}

/**
 * Drops failed ops whose most recent failure is older than `maxAgeDays` so
 * permanent failures cannot grow the queue forever. Age is measured from
 * `next_attempt_at` (last failure + at most a 30-minute backoff), not
 * `created_at`: an op queued long ago that only recently started failing must
 * keep retrying. Pending ops are never pruned (they are unsynced work).
 */
export async function pruneStaleFailedOps(
  db: AppDatabase,
  userId: string,
  nowMs = Date.now(),
  maxAgeDays = 30,
): Promise<void> {
  const cutoff = new Date(nowMs - maxAgeDays * 86_400_000).toISOString();
  await db.runAsync(
    `DELETE FROM pending_ops
      WHERE user_id = ? AND status = 'failed'
        AND COALESCE(next_attempt_at, created_at) < ?`,
    userId,
    cutoff,
  );
}

/** Removes every queued op for a user (sign-out cleanup). */
export async function clearUserOps(db: AppDatabase, userId: string): Promise<void> {
  await db.runAsync('DELETE FROM pending_ops WHERE user_id = ?', userId);
}
