import type { AppDatabase } from '@/db';

import { RemoteError } from '@/lib/errors';
import type { Remote } from '@/lib/remote';
import type { PendingOp } from '@/types';
import { saveCache } from './cache';
import {
  isOpReady,
  listOps,
  markFailed,
  markSynced,
  pruneStaleFailedOps,
  pruneSyncedOps,
  retryBackoffMs,
} from './queue';

/**
 * Flushes queued offline edits to the server, oldest first.
 *
 * Conflict rule: every queued edit stores `base_updated_at` — the server
 * `updated_at` of the row it was based on. Before applying an edit we fetch
 * the current server row; if the server row is NEWER than the edit's base,
 * the server wins: the stale local write is marked `failed` with a conflict
 * error (surfaced to the user) and the newer server data is cached. A stale
 * local write never overwrites newer server data.
 *
 * Returns a summary so callers can show how many changes synced / failed.
 */
/**
 * In-flight guard: the connectivity effect and the ready effect can both call
 * flush at the same time; concurrent runs would read the same pending ops and
 * apply them twice (goals.replace interleaving can even drop goals).
 *
 * A duplicate call returns `{0, 0}` immediately instead of queueing behind the
 * running flush — but it sets `rerunRequested`, so the in-flight run loops once
 * more when it finishes. That matters for manual Retry: `retryFailed` re-queues
 * failed ops and flushes, and if a flush is already running, its op snapshot
 * predates the re-queue — without the follow-up run the retried ops would sit
 * untouched until the next connectivity event.
 */
interface FlushEntry {
  rerunRequested: boolean;
}

const inFlight = new Map<string, FlushEntry>();

export async function flushQueue(
  db: AppDatabase,
  remote: Remote,
  userId: string,
  nowMs = Date.now(),
): Promise<{ synced: number; failed: number }> {
  const active = inFlight.get(userId);
  if (active) {
    active.rerunRequested = true;
    return { synced: 0, failed: 0 };
  }

  const entry: FlushEntry = { rerunRequested: false };
  inFlight.set(userId, entry);
  let total = { synced: 0, failed: 0 };
  try {
    do {
      entry.rerunRequested = false;
      const result = await flushQueueInner(db, remote, userId, nowMs);
      total = { synced: total.synced + result.synced, failed: total.failed + result.failed };
    } while (entry.rerunRequested);
    return total;
  } finally {
    inFlight.delete(userId);
  }
}

async function flushQueueInner(
  db: AppDatabase,
  remote: Remote,
  userId: string,
  nowMs: number,
): Promise<{ synced: number; failed: number }> {
  // Pending ops go immediately. Failed ops wait for their backoff window so a
  // permanent rejection is not retried on every connectivity event; the
  // manual Retry sync action clears that window and retries at once.
  const ops = (await listOps(db, userId)).filter((op) => isOpReady(op, nowMs));
  let synced = 0;
  let failed = 0;

  for (const op of ops) {
    try {
      const result = await applyOp(db, remote, userId, op);
      if (result === 'conflict') {
        await scheduleFailure(
          db,
          op,
          'Changed on another device — your edit was not applied.',
          nowMs,
        );
        failed += 1;
      } else {
        await markSynced(db, op.id);
        synced += 1;
      }
    } catch (error) {
      if (error instanceof RemoteError && error.network) {
        // Still offline: leave as pending for the next connectivity event.
        break;
      }
      // Server-side rejection: keep the error visible, never swallow it.
      await scheduleFailure(db, op, error instanceof Error ? error.message : String(error), nowMs);
      failed += 1;
    }
  }

  // Keep the table small: synced ops have served their purpose, and failed
  // ops older than the retention window are dropped.
  await pruneSyncedOps(db, userId);
  await pruneStaleFailedOps(db, userId, nowMs);

  return { synced, failed };
}

async function scheduleFailure(
  db: AppDatabase,
  op: PendingOp,
  error: string,
  nowMs: number,
): Promise<void> {
  const attempts = op.attempts + 1;
  const nextAttemptAt = new Date(nowMs + retryBackoffMs(attempts)).toISOString();
  await markFailed(db, op.id, error, { attempts, nextAttemptAt });
}

type ApplyResult = 'applied' | 'conflict';

async function applyOp(
  db: AppDatabase,
  remote: Remote,
  userId: string,
  op: PendingOp,
): Promise<ApplyResult> {
  const payload = JSON.parse(op.payload) as Record<string, unknown>;

  switch (op.kind) {
    case 'profile.update': {
      const server = await remote.fetchProfile(userId);
      if (!isCurrent(server, op.baseUpdatedAt)) {
        return 'conflict';
      }
      const updated = await remote.upsertProfile({
        id: userId,
        displayName: String(payload.displayName ?? server?.displayName ?? ''),
        dailyGoal: Number(payload.dailyGoal ?? server?.dailyGoal ?? 3),
        onboardingCompleted: Boolean(
          payload.onboardingCompleted ?? server?.onboardingCompleted ?? false,
        ),
      });
      await saveCache(db, userId, 'profile', updated);
      return 'applied';
    }

    case 'account.upsert': {
      const accounts = await remote.fetchAccounts(userId);
      const isRemoteId = typeof payload.id === 'string' && !payload.id.startsWith('local-');
      const target = accounts.find(
        (account) =>
          account.platform === payload.platform && (!isRemoteId || account.id === payload.id),
      );
      if (target && !isCurrent(target, op.baseUpdatedAt)) {
        return 'conflict';
      }
      const saved = await remote.upsertAccount({
        ...(isRemoteId ? { id: String(payload.id) } : {}),
        userId,
        platform: String(payload.platform),
        username: String(payload.username),
      });
      const next = accounts.some((account) => account.id === saved.id)
        ? accounts.map((account) => (account.id === saved.id ? saved : account))
        : [...accounts, saved];
      await saveCache(db, userId, 'accounts', next);
      return 'applied';
    }

    case 'account.delete': {
      const accountId = String(payload.id);
      if (accountId.startsWith('local-')) {
        // Synthetic ID created offline never existed on the server.
        return 'applied';
      }
      const accounts = await remote.fetchAccounts(userId);
      const target = accounts.find((account) => account.id === accountId);
      if (target && !isCurrent(target, op.baseUpdatedAt)) {
        return 'conflict';
      }
      await remote.deleteAccount(userId, accountId);
      await saveCache(
        db,
        userId,
        'accounts',
        accounts.filter((account) => account.id !== accountId),
      );
      return 'applied';
    }

    case 'goals.replace': {
      const serverGoals = await remote.fetchGoals(userId);
      const serverNewest = latestUpdatedAt(serverGoals);
      if (
        serverNewest !== null &&
        op.baseUpdatedAt &&
        timeMs(serverNewest) > timeMs(op.baseUpdatedAt)
      ) {
        return 'conflict';
      }
      const goals = await remote.replaceGoals(
        userId,
        (payload.goals as { platform: string; goalType: string; targetValue: number }[]).map(
          (goal) => ({
            platform: goal.platform as never,
            goalType: goal.goalType as never,
            targetValue: goal.targetValue,
          }),
        ),
      );
      await saveCache(db, userId, 'goals', goals);
      return 'applied';
    }

    default: {
      // Unknown op kind (forward compatibility): fail loudly, don't drop it.
      const exhaustive: never = op.kind;
      throw new Error(`Unknown pending op kind: ${String(exhaustive)}`);
    }
  }
}

/**
 * True when the server row is unchanged relative to the edit's base, or when
 * the edit has no base (first write). A NEWER server row means conflict.
 */
function isCurrent(
  server: { updatedAt: string } | null | undefined,
  baseUpdatedAt: string | null,
): boolean {
  if (!server) {
    return true; // Row deleted server-side; upsert will recreate it.
  }
  if (!baseUpdatedAt) {
    return true; // Edit wasn't based on a server snapshot (first offline write).
  }
  return timeMs(server.updatedAt) <= timeMs(baseUpdatedAt);
}

/** Parses an ISO timestamp to epoch ms; invalid values sort as oldest. */
export function timeMs(iso: string): number {
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Latest `updatedAt` across rows, or null when empty. Compares instants, not strings. */
export function latestUpdatedAt(rows: { updatedAt: string }[]): string | null {
  return rows.reduce<string | null>(
    (newest, row) =>
      newest === null || timeMs(row.updatedAt) > timeMs(newest) ? row.updatedAt : newest,
    null,
  );
}
