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
  created_at: string;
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
    createdAt: row.created_at,
  };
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
 * Marks an op failed with the reason. The error string is kept and surfaced in
 * the UI — sync failures are never silently swallowed.
 */
export async function markFailed(db: AppDatabase, opId: number, error: string): Promise<void> {
  await db.runAsync(
    "UPDATE pending_ops SET status = 'failed', error = ? WHERE id = ?",
    error,
    opId,
  );
}

/** Re-queues a failed op for the next flush (e.g. after the user retries). */
export async function retryOp(db: AppDatabase, opId: number): Promise<void> {
  await db.runAsync(
    "UPDATE pending_ops SET status = 'pending', error = NULL WHERE id = ? AND status = 'failed'",
    opId,
  );
}

/** Drops synced ops (keeps the table small); failed ops are retained. */
export async function pruneSyncedOps(db: AppDatabase, userId: string): Promise<void> {
  await db.runAsync("DELETE FROM pending_ops WHERE user_id = ? AND status = 'synced'", userId);
}

/** Removes every op for a user (sign-out cleanup). */
export async function clearUserOps(db: AppDatabase, userId: string): Promise<void> {
  await db.runAsync('DELETE FROM pending_ops WHERE user_id = ?', userId);
}
