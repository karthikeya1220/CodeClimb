import { create } from 'zustand';

import type { AppDatabase } from '@/db';
import { fetchCodeChefContests } from '@/platforms/codechef/contests';
import { fetchCodeforcesContests } from '@/platforms/codeforces/contests';
import { loadContestSnapshot, saveContestSnapshot } from '@/platforms/contests/cache';
import type { ContestSnapshot } from '@/platforms/contests/types';
import { fetchLeetCodeContests } from '@/platforms/leetcode/contests';
import type { PlatformId } from '@/types';

const PLATFORMS: readonly PlatformId[] = ['codeforces', 'leetcode', 'codechef'];

export interface PlatformContestState {
  snapshot: ContestSnapshot | null;
  loading: boolean;
  fromCache: boolean;
  error: string | null;
}

export interface ContestsFetchDeps {
  codeforces: () => Promise<ContestSnapshot>;
  leetcode: () => Promise<ContestSnapshot>;
  codechef: () => Promise<ContestSnapshot>;
}

const DEFAULT_DEPS: ContestsFetchDeps = {
  codeforces: () => fetchCodeforcesContests(),
  leetcode: () => fetchLeetCodeContests(),
  codechef: () => fetchCodeChefContests(),
};

function emptySlice(): PlatformContestState {
  return { snapshot: null, loading: false, fromCache: false, error: null };
}

type ContestsStoreState = {
  platforms: Record<PlatformId, PlatformContestState>;
  hydrated: boolean;

  hydrate: (db: AppDatabase) => Promise<void>;
  refreshPlatform: (db: AppDatabase, platform: PlatformId) => Promise<boolean>;
  refreshAll: (db: AppDatabase) => Promise<void>;
};

export function createContestsStore(deps: ContestsFetchDeps = DEFAULT_DEPS) {
  const epochs: Record<PlatformId, number> = {
    codeforces: 0,
    leetcode: 0,
    codechef: 0,
  };

  return create<ContestsStoreState>((set, get) => ({
    platforms: {
      codeforces: emptySlice(),
      leetcode: emptySlice(),
      codechef: emptySlice(),
    },
    hydrated: false,

    hydrate: async (db) => {
      const results = await Promise.all(
        PLATFORMS.map(async (platform) => {
          try {
            return { platform, snapshot: await loadContestSnapshot(db, platform) };
          } catch {
            return { platform, snapshot: null };
          }
        }),
      );

      set((state) => {
        const next = { ...state.platforms };
        for (const { platform, snapshot } of results) {
          if (snapshot && !next[platform].snapshot) {
            next[platform] = {
              ...next[platform],
              snapshot,
              fromCache: true,
            };
          }
        }
        return { platforms: next, hydrated: true };
      });
    },

    refreshPlatform: async (db, platform) => {
      // Single-flight guard per platform.
      if (get().platforms[platform].loading) {
        return false;
      }
      const epoch = ++epochs[platform];

      set((state) => ({
        platforms: {
          ...state.platforms,
          [platform]: {
            ...state.platforms[platform],
            loading: true,
            error: null,
          },
        },
      }));

      try {
        const snapshot = await deps[platform]();
        if (epoch !== epochs[platform]) {
          return false;
        }
        await saveContestSnapshot(db, snapshot);
        if (epoch !== epochs[platform]) {
          return false;
        }

        set((state) => ({
          platforms: {
            ...state.platforms,
            [platform]: {
              snapshot,
              loading: false,
              fromCache: false,
              error: null,
            },
          },
        }));
        return true;
      } catch (cause) {
        if (epoch !== epochs[platform]) {
          return false;
        }
        const message =
          cause instanceof Error ? cause.message : `Could not fetch ${platform} contests.`;

        // Preserve any previously cached snapshot on failure.
        set((state) => {
          const prev = state.platforms[platform];
          return {
            platforms: {
              ...state.platforms,
              [platform]: {
                ...prev,
                loading: false,
                fromCache: prev.snapshot !== null,
                error: message,
              },
            },
          };
        });
        return false;
      }
    },

    refreshAll: async (db) => {
      // Independent concurrent fetches — one platform failure never blocks the others.
      await Promise.allSettled(PLATFORMS.map((platform) => get().refreshPlatform(db, platform)));
    },
  }));
}

export const useContestsStore = createContestsStore();
