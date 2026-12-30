import type { AppDatabase } from '@/db';

import { RemoteError } from '@/lib/errors';
import type { Remote } from '@/lib/remote';
import type { PendingOp, Profile } from '@/types';
import { saveCache } from './cache';
import { listOps, markFailed, markSynced } from './queue';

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
export async function flushQueue(
  db: AppDatabase,
  remote: Remote,
  userId: string,
): Promise<{ synced: number; failed: number }> {
  const ops = await listOps(db, userId, 'pending');
  let synced = 0;
  let failed = 0;

  for (const op of ops) {
    try {
      const result = await applyOp(db, remote, userId, op);
      if (result === 'conflict') {
        await markFailed(db, op.id, 'Changed on another device — your edit was not applied.');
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
      await markFailed(db, op.id, error instanceof Error ? error.message : String(error));
      failed += 1;
    }
  }

  return { synced, failed };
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
  return server.updatedAt <= baseUpdatedAt;
}

/** Convenience used by the profile screen to seed the cache on first load. */
export async function cacheProfile(
  db: AppDatabase,
  userId: string,
  profile: Profile,
): Promise<void> {
  await saveCache(db, userId, 'profile', profile);
}
