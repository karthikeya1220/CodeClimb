import type { HomeSummary } from '@/types';

/**
 * SAMPLE DATA — used only to render the initial Home screen.
 *
 * Nothing here comes from a live source. When real tracking lands, replace the
 * `queryFn` in `src/app/(tabs)/index.tsx` with a repository that reads from
 * SQLite / a synced account instead of this fixture.
 */
export const HOME_SUMMARY_FIXTURE: HomeSummary = {
  totalSolved: 428,
  streakDays: 12,
  longestStreak: 31,
  dailyGoal: 3,
  platforms: [
    { platform: 'leetcode', solved: 286, total: 3600, solvedThisWeek: 14 },
    { platform: 'codeforces', solved: 104, total: 2200, solvedThisWeek: 5 },
    { platform: 'codechef', solved: 38, total: 1000, solvedThisWeek: 3 },
  ],
  mission: [
    {
      id: 'mission-1',
      title: 'Warm-up: two-sum variant',
      detail: 'Arrays · LeetCode Easy',
      minutes: 10,
      done: true,
    },
    {
      id: 'mission-2',
      title: 'One medium problem',
      detail: 'Dynamic Programming · timed attempt',
      minutes: 35,
      done: true,
    },
    {
      id: 'mission-3',
      title: 'Upsolve yesterday’s Div. 3',
      detail: 'Codeforces · problem B',
      minutes: 25,
      done: false,
    },
    {
      id: 'mission-4',
      title: 'Read the editorial you skipped',
      detail: 'Graphs · shortest paths',
      minutes: 15,
      done: false,
    },
    {
      id: 'mission-5',
      title: 'Redo a problem you failed last week',
      detail: 'Binary Search · on your own',
      minutes: 20,
      done: false,
    },
  ],
};
