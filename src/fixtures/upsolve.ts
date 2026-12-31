import type { RevisionTask } from '@/types';

/**
 * SAMPLE DATA — LeetCode-only spaced-review queue template.
 *
 * LeetCode's public GraphQL endpoint does not expose failed attempts, wrong
 * answers, or time-limit errors. These items are clearly labeled sample
 * entries so users can preview the revision workflow without fabricating
 * personal submission history.
 */
export const REVISION_TASKS_FIXTURE: RevisionTask[] = [
  {
    id: 'rev-1',
    problemTitle: 'Minimum Window Substring',
    platform: 'leetcode',
    difficulty: 'hard',
    reason: 'Sample template · sliding-window edge cases',
    dueInDays: 0,
    reviewRound: 1,
  },
  {
    id: 'rev-3',
    problemTitle: 'Coin Change',
    platform: 'leetcode',
    difficulty: 'medium',
    reason: 'Sample template · bottom-up DP recurrence',
    dueInDays: 1,
    reviewRound: 1,
  },
  {
    id: 'rev-6',
    problemTitle: 'LRU Cache',
    platform: 'leetcode',
    difficulty: 'medium',
    reason: 'Sample template · hash map + doubly linked list',
    dueInDays: 6,
    reviewRound: 1,
  },
];
