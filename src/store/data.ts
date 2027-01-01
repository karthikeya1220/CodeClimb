import type { AppDatabase } from '@/db';
import { create } from 'zustand';

import { RemoteError } from '@/lib/errors';
import type { Remote } from '@/lib/remote';
import { getRemote } from '@/lib/remote-singleton';
import { loadCachedAccounts, loadCachedGoals, loadCachedProfile, saveCache } from '@/offline/cache';
import {
  countUnsyncedOps,
  discardFailedOps,
  enqueueOp,
  listOps,
  retryFailedOps,
} from '@/offline/queue';
import { flushQueue, latestUpdatedAt } from '@/offline/sync';
import type { PlatformAccount, Profile, UserGoal } from '@/types';

export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';

type DataState = {
  profile: Profile | null;
  accounts: PlatformAccount[];
  goals: UserGoal[];
  status: LoadStatus;
  /** True when the visible data came from SQLite because the network failed. */
  fromCache: boolean;
  /** Queued/failed edits not yet on the server (pending changes badge). */
  unsyncedCount: number;
  error: string | null;

  /**
   * Cache-then-network load: cached rows render instantly, then the network
   * result replaces them. Offline ⇒ cached data + `fromCache: true`.
   */
  load: (db: AppDatabase, userId: string) => Promise<void>;

  /** Local-first profile edit; queues itself when offline. */
  updateProfile: (
    db: AppDatabase,
    userId: string,
    patch: Pick<Profile, 'displayName' | 'dailyGoal' | 'onboardingCompleted'>,
  ) => Promise<void>;

  /** Add/edit a linked platform account (never verified by entry). */
  saveAccount: (
    db: AppDatabase,
    userId: string,
    input: { id?: string; platform: PlatformAccount['platform']; username: string },
  ) => Promise<void>;

  /** Disconnect a linked account. */
  disconnectAccount: (db: AppDatabase, userId: string, accountId: string) => Promise<void>;

  /** Replace the full milestone set. */
  saveGoals: (
    db: AppDatabase,
    userId: string,
    goals: Pick<UserGoal, 'platform' | 'goalType' | 'targetValue'>[],
  ) => Promise<void>;

  /** Retry queued edits (called on connectivity regain + pull-to-refresh). */
  flush: (db: AppDatabase, userId: string) => Promise<void>;

  /**
   * Re-queues failed edits (conflicts, server rejections) and flushes again —
   * the escape hatch that lets the "waiting to sync" badge actually clear.
   */
  retryFailed: (db: AppDatabase, userId: string) => Promise<void>;

  /** Discards failed edits the user gives up on (pending edits are kept). */
  discardFailed: (db: AppDatabase, userId: string) => Promise<void>;

  /** Clears in-memory state on sign-out (the root shell also clears SQLite cache/ops). */
  reset: () => void;
};

/**
 * Data store factory — takes a `Remote` so tests inject fakes directly.
 *
 * Offline contract:
 *  - Reads: cache first, network replaces cache; network failure keeps cache.
 *  - Writes: try network; `RemoteError.network` ⇒ apply locally + queue;
 *    any other error ⇒ surface immediately (never queued, never swallowed).
 *  - Conflicts: handled inside `flushQueue` (server row newer than the edit's
 *    base ⇒ stale write marked failed, server data wins).
 */
export function createDataStore(remote: Remote) {
  return create<DataState>((set, get) => ({
    profile: null,
    accounts: [],
    goals: [],
    status: 'idle',
    fromCache: false,
    unsyncedCount: 0,
    error: null,

    load: async (db, userId) => {
      set({ status: 'loading', error: null });
      try {
        const [cachedProfile, cachedAccounts, cachedGoals] = await Promise.all([
          loadCachedProfile(db, userId),
          loadCachedAccounts(db, userId),
          loadCachedGoals(db, userId),
        ]);
        if (cachedProfile || cachedAccounts) {
          // Show the cache immediately while the network request runs.
          set({
            profile: cachedProfile,
            accounts: cachedAccounts ?? [],
            goals: cachedGoals ?? [],
            fromCache: true,
            status: 'ready',
          });
        }
      } catch {
        // Cache read failure is non-fatal; network load below still runs.
      }

      try {
        const [profile, accounts, goals] = await Promise.all([
          remote.fetchProfile(userId),
          remote.fetchAccounts(userId),
          remote.fetchGoals(userId),
        ]);
        await Promise.all([
          profile ? saveCache(db, userId, 'profile', profile) : Promise.resolve(),
          saveCache(db, userId, 'accounts', accounts),
          saveCache(db, userId, 'goals', goals),
        ]);
        set({
          profile,
          accounts,
          goals,
          fromCache: false,
          status: 'ready',
          error: null,
        });
      } catch (cause) {
        const cached = get().profile !== null || get().accounts.length > 0;
        if (cause instanceof RemoteError && cause.network && cached) {
          // Offline with cache: keep showing it, flag it, don't error out.
          set({ fromCache: true, status: 'ready', error: null });
        } else {
          set({
            status: 'error',
            error: cause instanceof Error ? cause.message : 'Could not load your data.',
          });
        }
      }

      set({ unsyncedCount: await countUnsyncedOps(db, userId) });
    },

    updateProfile: async (db, userId, patch) => {
      const base = get().profile;
      const optimistic: Profile = {
        id: userId,
        displayName: patch.displayName,
        dailyGoal: patch.dailyGoal,
        onboardingCompleted: patch.onboardingCompleted,
        createdAt: base?.createdAt ?? new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      // Local-first: the UI updates immediately.
      set({ profile: optimistic, error: null });
      await saveCache(db, userId, 'profile', optimistic);

      try {
        const saved = await remote.upsertProfile({
          id: userId,
          displayName: patch.displayName,
          dailyGoal: patch.dailyGoal,
          onboardingCompleted: patch.onboardingCompleted,
        });
        set({ profile: saved, fromCache: false });
        await saveCache(db, userId, 'profile', saved);
      } catch (cause) {
        if (cause instanceof RemoteError && cause.network) {
          await enqueueOp(db, {
            userId,
            kind: 'profile.update',
            payload: patch,
            baseUpdatedAt: base?.updatedAt ?? null,
          });
          set({ unsyncedCount: await countUnsyncedOps(db, userId), fromCache: true });
        } else {
          // Server rejection: revert to the last known state and surface the
          // reason — the edit is NOT queued for retry.
          revertProfile(set, base);
          set({ error: cause instanceof Error ? cause.message : 'Could not save your profile.' });
          throw cause;
        }
      }
    },

    saveAccount: async (db, userId, input) => {
      const before = get().accounts;
      const existing = before.find(
        (account) => account.platform === input.platform || (input.id && account.id === input.id),
      );
      // Duplicate prevention client-side too (server unique constraint is the
      // authority — this just avoids a pointless round trip).
      const duplicate = before.some(
        (account) => account.platform === input.platform && account.id !== input.id,
      );
      if (duplicate && !input.id) {
        set({ error: `A ${input.platform} account is already linked.` });
        throw new Error(`A ${input.platform} account is already linked.`);
      }

      const optimistic: PlatformAccount = {
        id: existing?.id ?? `local-${Date.now()}`,
        userId,
        platform: input.platform,
        username: input.username,
        verificationStatus: existing?.verificationStatus ?? 'unverified',
        createdAt: existing?.createdAt ?? new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      const nextAccounts = existing
        ? before.map((account) => (account.id === existing.id ? optimistic : account))
        : [...before, optimistic];
      set({ accounts: nextAccounts, error: null });
      await saveCache(db, userId, 'accounts', nextAccounts);

      try {
        const saved = await remote.upsertAccount({
          ...(input.id && !input.id.startsWith('local-') ? { id: input.id } : {}),
          userId,
          platform: input.platform,
          username: input.username,
        });
        const resolved = get().accounts.map((account) =>
          account.id === optimistic.id ? saved : account,
        );
        set({ accounts: resolved, fromCache: false });
        await saveCache(db, userId, 'accounts', resolved);
      } catch (cause) {
        if (cause instanceof RemoteError && cause.network) {
          await enqueueOp(db, {
            userId,
            kind: 'account.upsert',
            payload: { ...(input.id ? { id: input.id } : {}), ...input },
            baseUpdatedAt: existing?.id.startsWith('local-') ? null : (existing?.updatedAt ?? null),
          });
          set({ unsyncedCount: await countUnsyncedOps(db, userId), fromCache: true });
        } else {
          revertAccounts(set, before);
          set({ error: cause instanceof Error ? cause.message : 'Could not save the account.' });
          throw cause;
        }
      }
    },

    disconnectAccount: async (db, userId, accountId) => {
      const before = get().accounts;
      const target = before.find((account) => account.id === accountId);
      const next = before.filter((account) => account.id !== accountId);
      set({ accounts: next, error: null });
      await saveCache(db, userId, 'accounts', next);

      if (accountId.startsWith('local-')) {
        // Synthetic ID created offline never existed on the server.
        return;
      }

      try {
        await remote.deleteAccount(userId, accountId);
        set({ fromCache: false });
      } catch (cause) {
        if (cause instanceof RemoteError && cause.network) {
          await enqueueOp(db, {
            userId,
            kind: 'account.delete',
            payload: { id: accountId },
            baseUpdatedAt: target?.updatedAt ?? null,
          });
          set({ unsyncedCount: await countUnsyncedOps(db, userId), fromCache: true });
        } else {
          revertAccounts(set, before);
          set({
            error: cause instanceof Error ? cause.message : 'Could not disconnect the account.',
          });
          throw cause;
        }
      }
    },

    saveGoals: async (db, userId, goals) => {
      const before = get().goals;
      const optimistic: UserGoal[] = goals.map((goal, index) => ({
        id: before[index]?.id ?? `local-${Date.now()}-${index}`,
        userId,
        platform: goal.platform,
        goalType: goal.goalType,
        targetValue: goal.targetValue,
        createdAt: before[index]?.createdAt ?? new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }));
      set({ goals: optimistic, error: null });
      await saveCache(db, userId, 'goals', optimistic);

      try {
        const saved = await remote.replaceGoals(userId, goals);
        set({ goals: saved, fromCache: false });
        await saveCache(db, userId, 'goals', saved);
      } catch (cause) {
        if (cause instanceof RemoteError && cause.network) {
          await enqueueOp(db, {
            userId,
            kind: 'goals.replace',
            payload: { goals },
            baseUpdatedAt: latestUpdatedAt(before),
          });
          set({ unsyncedCount: await countUnsyncedOps(db, userId), fromCache: true });
        } else {
          set({
            goals: before,
            error: cause instanceof Error ? cause.message : 'Could not save goals.',
          });
          throw cause;
        }
      }
    },

    flush: async (db, userId) => {
      try {
        await flushQueue(db, remote, userId);
        // Ops that the server rejected stay failed — surface the first reason
        // instead of swallowing it (per-op detail lives in the queue table).
        const failedOps = await listOps(db, userId, 'failed');
        // Pull fresh server state after the flush so UI reflects reality.
        const profile = await remote.fetchProfile(userId);
        const accounts = await remote.fetchAccounts(userId);
        const goals = await remote.fetchGoals(userId);
        await Promise.all([
          profile ? saveCache(db, userId, 'profile', profile) : Promise.resolve(),
          saveCache(db, userId, 'accounts', accounts),
          saveCache(db, userId, 'goals', goals),
        ]);
        set({
          profile,
          accounts,
          goals,
          fromCache: false,
          error: failedOps.length > 0 ? failedOps[0].error : null,
        });
      } catch (cause) {
        if (cause instanceof RemoteError && cause.network) {
          // Still offline — cached data stays visible.
          set({ fromCache: true });
        } else {
          set({ error: cause instanceof Error ? cause.message : 'Could not sync your changes.' });
        }
      }
      set({ unsyncedCount: await countUnsyncedOps(db, userId) });
    },

    retryFailed: async (db, userId) => {
      await retryFailedOps(db, userId);
      await get().flush(db, userId);
    },

    discardFailed: async (db, userId) => {
      await discardFailedOps(db, userId);
      set({ error: null, unsyncedCount: await countUnsyncedOps(db, userId) });
    },

    reset: () => {
      // Memory-only. The root shell calls clearUserCache/clearUserOps for the
      // signed-out user at the same time, so cached rows and queued edits do
      // not linger on the device.
      set({
        profile: null,
        accounts: [],
        goals: [],
        status: 'idle',
        fromCache: false,
        unsyncedCount: 0,
        error: null,
      });
    },
  }));
}

type SetFn = (partial: Partial<DataState> | ((state: DataState) => Partial<DataState>)) => void;

function revertProfile(set: SetFn, base: Profile | null): void {
  set({ profile: base });
}

function revertAccounts(set: SetFn, accounts: PlatformAccount[]): void {
  set({ accounts });
}

/* -------------------------------------------------------------------------- */
/* App-wide instance                                                          */
/* -------------------------------------------------------------------------- */

export const useDataStore = createDataStore(getRemote());
