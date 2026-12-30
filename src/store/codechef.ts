import { create } from 'zustand';

import type { AppDatabase } from '@/db';
import { CodeChefApiError, fetchCodeChefProfile } from '@/platforms/codechef/api';
import {
  clearCodeChefCache,
  loadCodeChefSnapshot,
  saveCodeChefSnapshot,
} from '@/platforms/codechef/cache';
import {
  buildManualCodeChefSnapshot,
  normalizeCodeChefUsername,
  validateCodeChefManualStats,
} from '@/platforms/codechef/normalize';
import type {
  CodeChefErrorKind,
  CodeChefManualStatsInput,
  CodeChefSnapshot,
} from '@/platforms/codechef/types';

export interface CodeChefApiDeps {
  fetchProfile: (username: string) => Promise<never>;
}

const DEFAULT_DEPS: CodeChefApiDeps = {
  fetchProfile: fetchCodeChefProfile,
};

export type CodeChefStatus = 'idle' | 'ready' | 'error';

type CodeChefState = {
  usernameKey: string | null;
  snapshot: CodeChefSnapshot | null;
  status: CodeChefStatus;
  syncing: boolean;
  /** True when the visible snapshot was hydrated from SQLite (not freshly saved). */
  fromCache: boolean;
  error: string | null;
  errorKind: CodeChefErrorKind | null;

  hydrate: (db: AppDatabase, userId: string, username: string) => Promise<void>;
  /** Attempts remote lookup (currently reports `unavailable`) without clearing cached manual stats. */
  sync: (db: AppDatabase, userId: string, username: string) => Promise<boolean>;
  /** Saves user-entered CodeChef statistics locally in SQLite. */
  saveManualStats: (
    db: AppDatabase,
    userId: string,
    username: string,
    input: CodeChefManualStatsInput,
  ) => Promise<boolean>;
  clearCache: (db: AppDatabase, userId: string, username?: string) => Promise<void>;
  reset: () => void;
};

export function createCodeChefStore(deps: CodeChefApiDeps = DEFAULT_DEPS) {
  let syncEpoch = 0;

  return create<CodeChefState>((set, get) => ({
    usernameKey: null,
    snapshot: null,
    status: 'idle',
    syncing: false,
    fromCache: false,
    error: null,
    errorKind: null,

    hydrate: async (db, userId, username) => {
      const usernameKey = normalizeCodeChefUsername(username);
      if (!usernameKey) {
        get().reset();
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
          error: null,
          errorKind: null,
        });
      }
      const epoch = syncEpoch;

      try {
        const cached = await loadCodeChefSnapshot(db, userId, usernameKey);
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
      const usernameKey = normalizeCodeChefUsername(trimmed);
      if (!usernameKey) {
        set({
          error: 'CodeChef username is required.',
          errorKind: 'invalid_username',
          status: get().snapshot ? 'ready' : 'error',
        });
        return false;
      }

      if (get().syncing) {
        return false;
      }
      const epoch = ++syncEpoch;
      set({ syncing: true, error: null, errorKind: null });

      if (get().usernameKey !== usernameKey) {
        try {
          const cached = await loadCodeChefSnapshot(db, userId, usernameKey);
          if (epoch !== syncEpoch) {
            return false;
          }
          set({ usernameKey, snapshot: cached });
        } catch {
          if (epoch !== syncEpoch) {
            return false;
          }
          set({ usernameKey, snapshot: null });
        }
      }

      const hadCache = get().snapshot !== null && get().usernameKey === usernameKey;
      try {
        await deps.fetchProfile(trimmed);
        return false;
      } catch (cause) {
        if (epoch !== syncEpoch) {
          return false;
        }
        const message =
          cause instanceof Error
            ? cause.message
            : 'Automatic CodeChef sync is currently unavailable.';
        const kind: CodeChefErrorKind =
          cause instanceof CodeChefApiError ? cause.kind : 'unavailable';

        set({
          syncing: false,
          status: hadCache ? 'ready' : 'error',
          error: message,
          errorKind: kind,
        });
        return false;
      }
    },

    saveManualStats: async (db, userId, username, input) => {
      const trimmed = username.trim();
      const usernameKey = normalizeCodeChefUsername(trimmed);
      if (!usernameKey) {
        set({ error: 'CodeChef username is required.', errorKind: 'invalid_username' });
        return false;
      }

      const validated = validateCodeChefManualStats(input);
      if (!validated.ok) {
        set({ error: validated.error, errorKind: 'validation_error' });
        return false;
      }

      const epoch = ++syncEpoch;
      const snapshot = buildManualCodeChefSnapshot({
        username: trimmed,
        stats: validated.value,
      });
      await saveCodeChefSnapshot(db, userId, snapshot);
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
    },

    clearCache: async (db, userId, username) => {
      syncEpoch += 1;
      await clearCodeChefCache(db, userId, username);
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

export const useCodeChefStore = createCodeChefStore();
