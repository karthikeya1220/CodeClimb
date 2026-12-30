import { create } from 'zustand';

import type { AppDatabase } from '@/db';
import {
  fetchLeetCodeProfile,
  LeetCodeApiError,
  type LeetCodeRequestOptions,
  type RawLeetCodeProfileResponse,
} from '@/platforms/leetcode/api';
import {
  clearLeetCodeCache,
  loadLeetCodeSnapshot,
  saveLeetCodeSnapshot,
} from '@/platforms/leetcode/cache';
import { buildLeetCodeSnapshot, normalizeLeetCodeUsername } from '@/platforms/leetcode/normalize';
import type { LeetCodeErrorKind, LeetCodeSnapshot } from '@/platforms/leetcode/types';

export interface LeetCodeApiDeps {
  fetchProfile: (
    username: string,
    options?: LeetCodeRequestOptions,
  ) => Promise<RawLeetCodeProfileResponse>;
}

const DEFAULT_DEPS: LeetCodeApiDeps = {
  fetchProfile: fetchLeetCodeProfile,
};

export type LeetCodeStatus = 'idle' | 'loading' | 'ready' | 'error';

type LeetCodeState = {
  usernameKey: string | null;
  snapshot: LeetCodeSnapshot | null;
  status: LeetCodeStatus;
  /** True while a remote LeetCode lookup is in flight (single-flight guard). */
  syncing: boolean;
  /** True when showing cached data after hydration or a failed refresh. */
  fromCache: boolean;
  error: string | null;
  errorKind: LeetCodeErrorKind | null;

  hydrate: (db: AppDatabase, userId: string, username: string) => Promise<void>;
  sync: (db: AppDatabase, userId: string, username: string) => Promise<boolean>;
  clearCache: (db: AppDatabase, userId: string, username?: string) => Promise<void>;
  reset: () => void;
};

export function createLeetCodeStore(deps: LeetCodeApiDeps = DEFAULT_DEPS) {
  /**
   * Monotonic token incremented whenever the active username changes,
   * disconnects, or the user signs out so stale responses never overwrite
   * newer state or cache.
   */
  let syncEpoch = 0;

  return create<LeetCodeState>((set, get) => ({
    usernameKey: null,
    snapshot: null,
    status: 'idle',
    syncing: false,
    fromCache: false,
    error: null,
    errorKind: null,

    hydrate: async (db, userId, username) => {
      const usernameKey = normalizeLeetCodeUsername(username);
      if (!usernameKey) {
        get().reset();
        return;
      }

      if (get().usernameKey === usernameKey && get().snapshot && get().syncing) {
        return;
      }

      const switching = get().usernameKey !== null && get().usernameKey !== usernameKey;
      if (switching) {
        syncEpoch += 1;
        set({
          usernameKey,
          snapshot: null,
          status: 'idle',
          syncing: false,
          fromCache: false,
          error: null,
          errorKind: null,
        });
      }
      const epoch = syncEpoch;

      try {
        const cached = await loadLeetCodeSnapshot(db, userId, usernameKey);
        if (epoch !== syncEpoch) {
          return;
        }
        if (cached) {
          set({
            usernameKey,
            snapshot: cached,
            status: 'ready',
            fromCache: true,
            error: null,
            errorKind: null,
          });
        } else if (get().usernameKey !== usernameKey) {
          set({
            usernameKey,
            snapshot: null,
            status: 'idle',
            fromCache: false,
            error: null,
            errorKind: null,
          });
        }
      } catch {
        if (epoch !== syncEpoch) {
          return;
        }
        set({ usernameKey, status: 'idle' });
      }
    },

    sync: async (db, userId, username) => {
      const trimmed = username.trim();
      const usernameKey = normalizeLeetCodeUsername(trimmed);
      if (!usernameKey) {
        set({
          error: 'LeetCode username is required.',
          errorKind: 'invalid_username',
          status: get().snapshot ? 'ready' : 'error',
        });
        return false;
      }

      // Single-flight guard: claim synchronously before any await.
      if (get().syncing) {
        return false;
      }
      const epoch = ++syncEpoch;
      set({ syncing: true, error: null, errorKind: null });

      if (get().usernameKey !== usernameKey) {
        try {
          const cached = await loadLeetCodeSnapshot(db, userId, usernameKey);
          if (epoch !== syncEpoch) {
            return false;
          }
          set({
            usernameKey,
            snapshot: cached,
            fromCache: cached !== null,
          });
        } catch {
          if (epoch !== syncEpoch) {
            return false;
          }
          set({ usernameKey, snapshot: null, fromCache: false });
        }
      }

      const hadCache = get().snapshot !== null && get().usernameKey === usernameKey;
      set({
        usernameKey,
        status: hadCache ? 'ready' : 'loading',
        error: null,
        errorKind: null,
      });

      try {
        const raw = await deps.fetchProfile(trimmed);
        if (epoch !== syncEpoch) {
          return false;
        }

        const snapshot = buildLeetCodeSnapshot({ usernameKey, raw });
        await saveLeetCodeSnapshot(db, userId, snapshot);
        if (epoch !== syncEpoch) {
          return false;
        }

        set({
          usernameKey,
          snapshot,
          status: 'ready',
          syncing: false,
          fromCache: false,
          error: null,
          errorKind: null,
        });
        return true;
      } catch (cause) {
        if (epoch !== syncEpoch) {
          return false;
        }
        const message =
          cause instanceof Error ? cause.message : 'Could not fetch LeetCode data right now.';
        const kind: LeetCodeErrorKind =
          cause instanceof LeetCodeApiError ? cause.kind : 'api_error';

        // Preserve previously cached snapshot on failure.
        set({
          syncing: false,
          status: hadCache ? 'ready' : 'error',
          fromCache: hadCache,
          error: message,
          errorKind: kind,
        });
        return false;
      }
    },

    clearCache: async (db, userId, username) => {
      syncEpoch += 1;
      await clearLeetCodeCache(db, userId, username);
      set({
        usernameKey: null,
        snapshot: null,
        status: 'idle',
        syncing: false,
        fromCache: false,
        error: null,
        errorKind: null,
      });
    },

    reset: () => {
      syncEpoch += 1;
      set({
        usernameKey: null,
        snapshot: null,
        status: 'idle',
        syncing: false,
        fromCache: false,
        error: null,
        errorKind: null,
      });
    },
  }));
}

export const useLeetCodeStore = createLeetCodeStore();
