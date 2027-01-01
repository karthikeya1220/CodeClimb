import { create } from 'zustand';

import type { AppDatabase } from '@/db';
import { loadContestSnapshot, saveContestSnapshot } from '@/platforms/contests/cache';
import type { ContestFetchStatus, ContestSnapshot } from '@/platforms/contests/types';
import { ContestFetchError, fetchLeetCodeContests } from '@/platforms/leetcode/contests';
import type { PlatformId } from '@/types';

export interface PlatformContestState {
  snapshot: ContestSnapshot | null;
  loading: boolean;
  fromCache: boolean;
  error: string | null;
  /** Explicit result of the most recent load attempt. */
  lastFetchStatus: 'idle' | ContestFetchStatus;
}

export interface ContestsFetchDeps {
  leetcode: () => Promise<ContestSnapshot>;
}

const DEFAULT_DEPS: ContestsFetchDeps = {
  leetcode: () => fetchLeetCodeContests(),
};

function emptySlice(): PlatformContestState {
  return {
    snapshot: null,
    loading: false,
    fromCache: false,
    error: null,
    lastFetchStatus: 'idle',
  };
}

export function classifyContestFetchError(cause: unknown): 'timeout' | 'malformed' | 'error' {
  // Preferred path: structured kind from ContestFetchError.
  if (cause instanceof ContestFetchError) {
    return cause.kind;
  }
  // Fallback for foreign errors (kept loose; don't rely on exact copy).
  const message = cause instanceof Error ? cause.message : String(cause ?? '');
  if (/timed out|timeout|abort/i.test(message)) {
    return 'timeout';
  }
  if (/malformed|incomplete|invalid|unexpected/i.test(message)) {
    return 'malformed';
  }
  return 'error';
}

type ContestsStoreState = {
  platforms: Record<PlatformId, PlatformContestState>;
  hydrated: boolean;

  hydrate: (db: AppDatabase) => Promise<void>;
  refreshPlatform: (db: AppDatabase, platform?: PlatformId) => Promise<boolean>;
  refreshAll: (db: AppDatabase) => Promise<void>;
};

export function createContestsStore(deps: ContestsFetchDeps = DEFAULT_DEPS) {
  let epoch = 0;

  return create<ContestsStoreState>((set, get) => ({
    platforms: {
      leetcode: emptySlice(),
    },
    hydrated: false,

    hydrate: async (db) => {
      let snapshot: ContestSnapshot | null = null;
      try {
        snapshot = await loadContestSnapshot(db, 'leetcode');
      } catch {
        snapshot = null;
      }

      set((state) => {
        const next = { ...state.platforms };
        if (snapshot && !next.leetcode.snapshot) {
          next.leetcode = {
            ...next.leetcode,
            snapshot,
            fromCache: true,
            lastFetchStatus: 'cached',
          };
        }
        return { platforms: next, hydrated: true };
      });
    },

    refreshPlatform: async (db) => {
      if (get().platforms.leetcode.loading) {
        return false;
      }
      const myEpoch = ++epoch;

      set((state) => ({
        platforms: {
          leetcode: {
            ...state.platforms.leetcode,
            loading: true,
            error: null,
          },
        },
      }));

      try {
        const snapshot = await deps.leetcode();
        if (myEpoch !== epoch) {
          return false;
        }
        await saveContestSnapshot(db, snapshot);
        if (myEpoch !== epoch) {
          return false;
        }

        set({
          platforms: {
            leetcode: {
              snapshot,
              loading: false,
              fromCache: false,
              error: null,
              lastFetchStatus: 'ok',
            },
          },
        });
        return true;
      } catch (cause) {
        if (myEpoch !== epoch) {
          return false;
        }
        const message =
          cause instanceof Error ? cause.message : 'Could not fetch LeetCode contests.';
        const status = classifyContestFetchError(cause);

        set((state) => {
          const prev = state.platforms.leetcode;
          return {
            platforms: {
              leetcode: {
                ...prev,
                loading: false,
                fromCache: prev.snapshot !== null,
                error: message,
                lastFetchStatus: status,
              },
            },
          };
        });
        return false;
      }
    },

    refreshAll: async (db) => {
      await get().refreshPlatform(db, 'leetcode');
    },
  }));
}

export const useContestsStore = createContestsStore();
