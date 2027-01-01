import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useMemo } from 'react';

import { buildDailyRecommendations } from '@/recommendations/engine';
import { useAuthStore } from '@/store/auth';
import { useCatalogStore } from '@/store/catalog';
import { useContestsStore } from '@/store/contests';
import { useLeetCodeStore } from '@/store/leetcode';
import { useRecommendationsStore } from '@/store/recommendations';
import { useReviewStore } from '@/store/review';
import { useSettingsStore } from '@/store/settings';

/**
 * One recommendation pipeline for Home and Practice: same inputs, same
 * dismissals. Screens pass their clock so time-based rules stay in sync.
 */
export function useDailyRecommendations(nowMs: number) {
  const db = useSQLiteContext();
  const authUser = useAuthStore((state) => state.user);
  const dailyGoal = useSettingsStore((state) => state.settings.dailyGoal);
  const lcSnapshot = useLeetCodeStore((state) => state.snapshot);
  const contestSnapshot = useContestsStore((state) => state.platforms.leetcode.snapshot);
  const catalogProblems = useCatalogStore((state) => state.problems);
  const solvedSlugs = useCatalogStore((state) => state.solvedSlugs);
  const reviewItems = useReviewStore((state) => state.items);
  const dismissedIds = useRecommendationsStore((state) => state.dismissedIds);
  const load = useRecommendationsStore((state) => state.load);
  const dismissAction = useRecommendationsStore((state) => state.dismiss);
  const restoreAction = useRecommendationsStore((state) => state.restore);

  useEffect(() => {
    if (!authUser) return;
    void load(db, authUser.id);
  }, [authUser, db, load]);

  // The engine's time rules are day/hour-granular, but callers tick nowMs
  // every second. Snap the clock to the hour (never before today's local
  // midnight, so the date key can't jump back across a night boundary) so a
  // 1 Hz tick does not rebuild the whole recommendation list.
  const basis = useMemo(() => {
    const hourFloored = Math.floor(nowMs / 3_600_000) * 3_600_000;
    const dayStart = new Date(nowMs);
    dayStart.setHours(0, 0, 0, 0);
    return Math.max(hourFloored, dayStart.getTime());
  }, [nowMs]);

  const daily = useMemo(
    () =>
      buildDailyRecommendations({
        leetcode: lcSnapshot,
        upcomingContests: contestSnapshot?.contests ?? [],
        dailyGoal,
        dismissedIds,
        nowMs: basis,
        catalogProblems,
        solvedSlugs,
        reviewItems,
      }),
    [
      lcSnapshot,
      contestSnapshot,
      dailyGoal,
      dismissedIds,
      basis,
      catalogProblems,
      solvedSlugs,
      reviewItems,
    ],
  );

  const dismiss = useCallback(
    (recId: string) => {
      if (!authUser) return;
      void dismissAction(db, authUser.id, recId);
    },
    [authUser, db, dismissAction],
  );

  const restore = useCallback(async () => {
    if (!authUser) return;
    await restoreAction(db, authUser.id);
  }, [authUser, db, restoreAction]);

  return { daily, dismissedIds, dismiss, restore };
}
