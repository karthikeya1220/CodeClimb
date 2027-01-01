import { create } from 'zustand';

import type { AppDatabase } from '@/db';
import { clearDismissedRecs, dismissRec, loadDismissedRecs } from '@/db/upsolve';

type RecommendationsState = {
  dismissedIds: string[];
  /** User id whose dismissed IDs are already loaded. */
  loadedFor: string | null;
  load: (db: AppDatabase, userId: string) => Promise<void>;
  dismiss: (db: AppDatabase, userId: string, recId: string) => Promise<void>;
  restore: (db: AppDatabase, userId: string) => Promise<void>;
  reset: () => void;
};

/**
 * Shared dismissal state for recommendations. Home and Practice read the same
 * store, so dismissing or restoring on one screen updates the other at once.
 */
export const useRecommendationsStore = create<RecommendationsState>((set, get) => ({
  dismissedIds: [],
  loadedFor: null,

  load: async (db, userId) => {
    if (get().loadedFor === userId) return;
    try {
      const ids = await loadDismissedRecs(db, userId);
      set({ dismissedIds: ids, loadedFor: userId });
    } catch {
      // Leave `loadedFor` unset: a failed load must not masquerade as "loaded",
      // or the next screen would show dismissed items forever.
    }
  },

  dismiss: async (db, userId, recId) => {
    set((state) =>
      state.dismissedIds.includes(recId) ? state : { dismissedIds: [...state.dismissedIds, recId] },
    );
    try {
      await dismissRec(db, userId, recId);
    } catch {
      // The optimistic dismiss stays in memory for this session.
    }
  },

  restore: async (db, userId) => {
    set({ dismissedIds: [] });
    try {
      await clearDismissedRecs(db, userId);
    } catch {
      // Restore still applies in memory for this session.
    }
  },

  reset: () => set({ dismissedIds: [], loadedFor: null }),
}));
