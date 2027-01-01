import { create } from 'zustand';

import type { AppDatabase } from '@/db';
import { loadUpsolveItems, type UpsolveItem } from '@/db/upsolve';

type ReviewState = {
  items: UpsolveItem[];
  hydrated: boolean;
  /** Re-reads the user's SM-2 queue from SQLite. */
  load: (db: AppDatabase, userId: string) => Promise<void>;
  /** Local optimistic updates after add/review/snooze/delete. */
  setItems: (updater: UpsolveItem[] | ((prev: UpsolveItem[]) => UpsolveItem[])) => void;
  reset: () => void;
};

/**
 * Shared SM-2 queue state. The Practice tab uses it, and the floating tab bar
 * reads it for the due-review badge, so both stay in sync without extra reads.
 */
export const useReviewStore = create<ReviewState>((set) => ({
  items: [],
  hydrated: false,

  load: async (db, userId) => {
    try {
      const items = await loadUpsolveItems(db, userId);
      set({ items, hydrated: true });
    } catch {
      set({ hydrated: true });
    }
  },

  setItems: (updater) =>
    set((state) => ({
      items: typeof updater === 'function' ? updater(state.items) : updater,
    })),

  reset: () => set({ items: [], hydrated: false }),
}));
