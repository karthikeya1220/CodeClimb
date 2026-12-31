import type { HomeSummary } from '@/types';

/**
 * SAMPLE DATA — used only for the optional daily checklist on Home.
 * Live LeetCode stats come exclusively from `useLeetCodeStore`.
 */
export const HOME_SUMMARY_FIXTURE: HomeSummary = {
  totalSolved: 0,
  streakDays: 0,
  longestStreak: 0,
  dailyGoal: 3,
  platforms: [],
  mission: [
    {
      id: 'mission-1',
      title: 'Warm up with an Easy problem',
      detail: 'Arrays or Hash Table · 10 min',
      minutes: 10,
      done: false,
    },
    {
      id: 'mission-2',
      title: 'Focused Medium attempt',
      detail: 'Timed 35 min before checking hints',
      minutes: 35,
      done: false,
    },
    {
      id: 'mission-3',
      title: 'Re-solve a recent accepted problem',
      detail: 'Write the optimal solution from memory',
      minutes: 20,
      done: false,
    },
  ],
};
