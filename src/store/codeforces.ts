import { create } from 'zustand';

import type { AppDatabase } from '@/db';
import {
  CODEFORCES_REQUEST_GAP_MS,
  CodeforcesApiError,
  DEFAULT_STATUS_COUNT,
  fetchUserInfo,
  fetchUserRating,
  fetchUserStatus,
  type CodeforcesRequestOptions,
  type RawCodeforcesRatingChange,
  type RawCodeforcesSubmission,
  type RawCodeforcesUser,
} from '@/platforms/codeforces/api';
import {
  clearCodeforcesCache,
  loadCodeforcesSnapshot,
  saveCodeforcesSnapshot,
} from '@/platforms/codeforces/cache';
import { buildCodeforcesSnapshot } from '@/platforms/codeforces/normalize';
import type { CodeforcesErrorKind, CodeforcesSnapshot } from '@/platforms/types';

export interface CodeforcesApiDeps {
  fetchUserInfo: (handle: string, options?: CodeforcesRequestOptions) => Promise<RawCodeforcesUser>;
  fetchUserRating: (
    handle: string,
    options?: CodeforcesRequestOptions,
  ) => Promise<RawCodeforcesRatingChange[]>;
  fetchUserStatus: (
    handle: string,
    options?: CodeforcesRequestOptions & { from?: number; count?: number },
  ) => Promise<RawCodeforcesSubmission[]>;
  requestGapMs: number;
  statusCountLimit: number;
}

const DEFAULT_DEPS: CodeforcesApiDeps = {
  fetchUserInfo,
  fetchUserRating,
  fetchUserStatus,
  requestGapMs: CODEFORCES_REQUEST_GAP_MS,
  statusCountLimit: DEFAULT_STATUS_COUNT,
};

function sleep(ms: number): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export type CodeforcesStatus = 'idle' | 'loading' | 'ready' | 'error';

type CodeforcesState = {
  handleKey: string | null;
  snapshot: CodeforcesSnapshot | null;
  status: CodeforcesStatus;
  /** True while a remote Codeforces sync is in flight (single-flight guard). */
  syncing: boolean;
  /** True when showing cached data after a failed or skipped remote refresh. */
  fromCache: boolean;
  error: string | null;
  errorKind: CodeforcesErrorKind | null;

  /**
   * Loads the cached snapshot from SQLite for `(userId, handle)` without
   * hitting the network.
   */
  hydrate: (db: AppDatabase, userId: string, handle: string) => Promise<void>;

  /**
   * Verifies the handle via `user.info` and syncs rating + submission history.
   * Respects Codeforces rate limits and prevents overlapping syncs.
   * Never erases cached data on failure.
   */
  sync: (db: AppDatabase, userId: string, handle: string) => Promise<boolean>;

  /** Clears cached SQLite row for a disconnected handle and resets memory. */
  clearCache: (db: AppDatabase, userId: string, handle?: string) => Promise<void>;

  /** Clears in-memory state (e.g. on sign-out or handle disconnect). */
  reset: () => void;
};

export function createCodeforcesStore(deps: CodeforcesApiDeps = DEFAULT_DEPS) {
  /**
   * Monotonic token incremented whenever the active handle changes, disconnects,
   * or the user signs out. Any in-flight sync whose token no longer matches is
   * discarded so stale data can never overwrite newer state.
   */
  let syncEpoch = 0;

  return create<CodeforcesState>((set, get) => ({
    handleKey: null,
    snapshot: null,
    status: 'idle',
    syncing: false,
    fromCache: false,
    error: null,
    errorKind: null,

    hydrate: async (db, userId, handle) => {
      const handleKey = handle.trim().toLowerCase();
      if (!handleKey) {
        get().reset();
        return;
      }

      // Avoid clobbering an already-loaded snapshot for the same handle while syncing.
      if (get().handleKey === handleKey && get().snapshot && get().syncing) {
        return;
      }

      const switchingHandle = get().handleKey !== null && get().handleKey !== handleKey;
      if (switchingHandle) {
        syncEpoch += 1;
        set({
          handleKey,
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
        const cached = await loadCodeforcesSnapshot(db, userId, handleKey);
        if (epoch !== syncEpoch) {
          return;
        }
        if (cached) {
          set({
            handleKey,
            snapshot: cached,
            status: 'ready',
            fromCache: true,
            error: null,
            errorKind: null,
          });
        } else if (get().handleKey !== handleKey) {
          set({
            handleKey,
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
        // Non-fatal cache read failure; allow manual sync to recover.
        set({ handleKey, status: 'idle' });
      }
    },

    sync: async (db, userId, handle) => {
      const trimmed = handle.trim();
      const handleKey = trimmed.toLowerCase();
      if (!handleKey) {
        set({
          error: 'Codeforces handle is required.',
          errorKind: 'invalid_handle',
          status: get().snapshot ? 'ready' : 'error',
        });
        return false;
      }

      // Single-flight guard: claim `syncing: true` synchronously BEFORE any
      // `await` so two rapid taps cannot both pass the check.
      if (get().syncing) {
        return false;
      }
      const epoch = ++syncEpoch;
      set({ syncing: true, error: null, errorKind: null });

      // Ensure any cached snapshot for this handle is visible immediately.
      if (get().handleKey !== handleKey) {
        try {
          const cached = await loadCodeforcesSnapshot(db, userId, handleKey);
          if (epoch !== syncEpoch) {
            return false;
          }
          set({
            handleKey,
            snapshot: cached,
            fromCache: cached !== null,
          });
        } catch {
          if (epoch !== syncEpoch) {
            return false;
          }
          set({ handleKey, snapshot: null, fromCache: false });
        }
      }

      const hadCache = get().snapshot !== null && get().handleKey === handleKey;
      set({
        handleKey,
        status: hadCache ? 'ready' : 'loading',
        error: null,
        errorKind: null,
      });

      try {
        // 1. Confirm handle exists via official `user.info` (does NOT prove ownership).
        const rawUser = await deps.fetchUserInfo(trimmed);
        if (epoch !== syncEpoch) {
          return false;
        }
        const canonicalHandle = rawUser.handle;

        // 2. Respect Codeforces rate limit (~1 request / 2 seconds).
        await sleep(deps.requestGapMs);
        if (epoch !== syncEpoch) {
          return false;
        }
        const rawRatings = await deps.fetchUserRating(canonicalHandle);
        if (epoch !== syncEpoch) {
          return false;
        }

        // 3. Fetch submission history (capped at statusCountLimit for mobile safety).
        await sleep(deps.requestGapMs);
        if (epoch !== syncEpoch) {
          return false;
        }
        const rawSubmissions = await deps.fetchUserStatus(canonicalHandle, {
          from: 1,
          count: deps.statusCountLimit,
        });
        if (epoch !== syncEpoch) {
          return false;
        }

        const snapshot = buildCodeforcesSnapshot({
          handleKey,
          rawUser,
          rawRatings,
          rawSubmissions,
          fetchedCountLimit: deps.statusCountLimit,
        });

        await saveCodeforcesSnapshot(db, userId, snapshot);
        if (epoch !== syncEpoch) {
          return false;
        }

        set({
          handleKey,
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
          cause instanceof Error ? cause.message : 'Could not sync Codeforces data right now.';
        const kind: CodeforcesErrorKind =
          cause instanceof CodeforcesApiError ? cause.kind : 'api_error';

        // Preserve previously cached snapshot on failure!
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

    clearCache: async (db, userId, handle) => {
      syncEpoch += 1;
      await clearCodeforcesCache(db, userId, handle);
      set({
        handleKey: null,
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
        handleKey: null,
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

export const useCodeforcesStore = createCodeforcesStore();
