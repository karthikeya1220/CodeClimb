import type { RevisionTask } from '@/types';

/**
 * SAMPLE DATA — used only to render the Upsolve screen.
 *
 * Replace the `queryFn` in `src/app/(tabs)/upsolve.tsx` with a SQLite-backed
 * revision queue once problem attempts are recorded locally.
 */
export const REVISION_TASKS_FIXTURE: RevisionTask[] = [
  {
    id: 'rev-1',
    problemTitle: 'Minimum Window Substring',
    platform: 'leetcode',
    difficulty: 'hard',
    reason: 'Wrong answer on the sliding-window edge case',
    dueInDays: 0,
    reviewRound: 1,
  },
  {
    id: 'rev-2',
    problemTitle: 'Array Recovery',
    platform: 'codeforces',
    difficulty: 'medium',
    reason: 'Failed during the contest, solved only after a hint',
    dueInDays: 0,
    reviewRound: 2,
  },
  {
    id: 'rev-3',
    problemTitle: 'Coin Change',
    platform: 'leetcode',
    difficulty: 'medium',
    reason: 'Ran out of time, recurrence written twice',
    dueInDays: 1,
    reviewRound: 1,
  },
  {
    id: 'rev-4',
    problemTitle: 'Connected Vertex',
    platform: 'codeforces',
    difficulty: 'hard',
    reason: 'Read the editorial instead of solving it',
    dueInDays: 2,
    reviewRound: 1,
  },
  {
    id: 'rev-5',
    problemTitle: 'Tree Burning',
    platform: 'codechef',
    difficulty: 'hard',
    reason: 'Time limit exceeded on the last submission',
    dueInDays: 4,
    reviewRound: 2,
  },
  {
    id: 'rev-6',
    problemTitle: 'LRU Cache',
    platform: 'leetcode',
    difficulty: 'medium',
    reason: 'Needed a second attempt to get the design right',
    dueInDays: 6,
    reviewRound: 1,
  },
];
