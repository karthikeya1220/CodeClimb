import type { SQLiteDatabase } from 'expo-sqlite';
import { create } from 'zustand';

import { DEFAULT_SETTINGS, loadSettings, saveSettings } from '@/db/settings';
import type { AppSettings } from '@/types';

export type SettingsStatus = 'idle' | 'loading' | 'ready' | 'error';

type SettingsState = {
  settings: AppSettings;
  status: SettingsStatus;
  error: string | null;
  /** Reads persisted settings from SQLite. Safe to call more than once. */
  hydrate: (db: SQLiteDatabase) => Promise<void>;
  /** Writes a patch to SQLite first, then publishes it to the UI. */
  save: (db: SQLiteDatabase, patch: Partial<AppSettings>) => Promise<void>;
};

export const useSettingsStore = create<SettingsState>((set, get) => ({
  settings: DEFAULT_SETTINGS,
  status: 'idle',
  error: null,

  hydrate: async (db) => {
    const { status } = get();
    if (status === 'loading' || status === 'ready') {
      return;
    }
    set({ status: 'loading', error: null });
    try {
      const settings = await loadSettings(db);
      set({ settings, status: 'ready', error: null });
    } catch (cause) {
      set({ status: 'error', error: toMessage(cause) });
    }
  },

  save: async (db, patch) => {
    try {
      await saveSettings(db, patch);
      set({ settings: { ...get().settings, ...patch }, error: null });
    } catch (cause) {
      set({ error: toMessage(cause) });
      throw cause;
    }
  },
}));

function toMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : 'Something went wrong while saving settings.';
}
