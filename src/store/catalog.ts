import { create } from 'zustand';

import type { AppDatabase } from '@/db';
import {
  isCatalogStale,
  loadProblemCatalog,
  loadSolvedProblemSlugs,
  recordSolvedProblems,
  saveProblemCatalog,
} from '@/db/catalog';
import { fetchLeetCodeCatalog } from '@/platforms/leetcode/catalog';
import type { LeetCodeRecentSubmission } from '@/platforms/leetcode/types';
import type { Problem } from '@/types';

export interface CatalogApiDeps {
  fetchCatalog: () => Promise<Problem[]>;
}

const DEFAULT_DEPS: CatalogApiDeps = {
  fetchCatalog: () => fetchLeetCodeCatalog(),
};

export type CatalogStatus = 'idle' | 'loading' | 'ready' | 'error';

type CatalogState = {
  problems: Problem[];
  fetchedAt: string | null;
  /** Solved LeetCode slugs accumulated from accepted submissions. */
  solvedSlugs: string[];
  status: CatalogStatus;
  /** True while a remote catalog fetch is running (single-flight guard). */
  syncing: boolean;
  error: string | null;

  hydrate: (db: AppDatabase, userId: string) => Promise<void>;
  sync: (db: AppDatabase, userId: string) => Promise<boolean>;
  refreshIfStale: (db: AppDatabase, userId: string) => Promise<void>;
  recordSolved: (
    db: AppDatabase,
    userId: string,
    submissions: LeetCodeRecentSubmission[],
  ) => Promise<void>;
  reset: () => void;
};

export function createCatalogStore(deps: CatalogApiDeps = DEFAULT_DEPS) {
  let epoch = 0;

  return create<CatalogState>((set, get) => ({
    problems: [],
    fetchedAt: null,
    solvedSlugs: [],
    status: 'idle',
    syncing: false,
    error: null,

    hydrate: async (db, userId) => {
      const localEpoch = ++epoch;
      try {
        const [{ problems, fetchedAt }, solvedSlugs] = await Promise.all([
          loadProblemCatalog(db),
          loadSolvedProblemSlugs(db, userId),
        ]);
        if (localEpoch !== epoch) return;
        set({
          problems,
          fetchedAt,
          solvedSlugs,
          status: problems.length > 0 ? 'ready' : 'idle',
          error: null,
        });
      } catch {
        if (localEpoch !== epoch) return;
        set({ status: get().problems.length > 0 ? 'ready' : 'idle' });
      }
    },

    refreshIfStale: async (db, userId) => {
      const { problems, fetchedAt, syncing } = get();
      if (syncing) return;
      if (problems.length === 0 || isCatalogStale(fetchedAt)) {
        await get().sync(db, userId);
      }
    },

    sync: async (db, userId) => {
      if (get().syncing) return false;
      const hadProblems = get().problems.length > 0;
      set({ syncing: true, status: hadProblems ? 'ready' : 'loading', error: null });

      try {
        const problems = await deps.fetchCatalog();
        if (problems.length === 0) {
          throw new Error('LeetCode returned an empty problem list.');
        }
        const fetchedAt = new Date().toISOString();
        await saveProblemCatalog(db, problems, fetchedAt);
        const solvedSlugs = await loadSolvedProblemSlugs(db, userId);
        set({
          problems,
          fetchedAt,
          solvedSlugs,
          status: 'ready',
          syncing: false,
          error: null,
        });
        return true;
      } catch (cause) {
        set({
          syncing: false,
          status: hadProblems ? 'ready' : 'error',
          error: cause instanceof Error ? cause.message : 'Could not load the problem catalog.',
        });
        return false;
      }
    },

    recordSolved: async (db, userId, submissions) => {
      if (submissions.length === 0) return;
      try {
        const inserted = await recordSolvedProblems(db, userId, submissions);
        if (inserted === 0) return;
        const solvedSlugs = await loadSolvedProblemSlugs(db, userId);
        set({ solvedSlugs });
      } catch {
        // Solved history is additive; a failed write must not break sync UI.
      }
    },

    reset: () => {
      epoch += 1;
      set({
        problems: [],
        fetchedAt: null,
        solvedSlugs: [],
        status: 'idle',
        syncing: false,
        error: null,
      });
    },
  }));
}

export const useCatalogStore = createCatalogStore();
