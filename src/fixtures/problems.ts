import type { Problem } from '@/types';

/**
 * SAMPLE DATA — small curated LeetCode catalog for browsing by difficulty &
 * topic. Clearly labeled as sample data in the Practice tab.
 */
export const PROBLEMS_FIXTURE: Problem[] = [
  {
    id: 'lc-two-sum',
    title: 'Two Sum',
    platform: 'leetcode',
    difficulty: 'easy',
    topics: ['Arrays', 'Hash Table'],
    acceptance: 54,
    estimatedMinutes: 15,
  },
  {
    id: 'lc-valid-parentheses',
    title: 'Valid Parentheses',
    platform: 'leetcode',
    difficulty: 'easy',
    topics: ['Stack', 'Strings'],
    acceptance: 41,
    estimatedMinutes: 15,
  },
  {
    id: 'lc-best-time-stock',
    title: 'Best Time to Buy and Sell Stock',
    platform: 'leetcode',
    difficulty: 'easy',
    topics: ['Arrays', 'Dynamic Programming'],
    acceptance: 54,
    estimatedMinutes: 15,
  },
  {
    id: 'lc-longest-substring',
    title: 'Longest Substring Without Repeating Characters',
    platform: 'leetcode',
    difficulty: 'medium',
    topics: ['Strings', 'Sliding Window', 'Hash Table'],
    acceptance: 35,
    estimatedMinutes: 25,
  },
  {
    id: 'lc-course-schedule',
    title: 'Course Schedule',
    platform: 'leetcode',
    difficulty: 'medium',
    topics: ['Graphs', 'Topological Sort'],
    acceptance: 47,
    estimatedMinutes: 30,
  },
  {
    id: 'lc-coin-change',
    title: 'Coin Change',
    platform: 'leetcode',
    difficulty: 'medium',
    topics: ['Dynamic Programming'],
    acceptance: 44,
    estimatedMinutes: 30,
  },
  {
    id: 'lc-search-rotated',
    title: 'Search in Rotated Sorted Array',
    platform: 'leetcode',
    difficulty: 'medium',
    topics: ['Arrays', 'Binary Search'],
    acceptance: 41,
    estimatedMinutes: 25,
  },
  {
    id: 'lc-trapping-rain-water',
    title: 'Trapping Rain Water',
    platform: 'leetcode',
    difficulty: 'hard',
    topics: ['Arrays', 'Two Pointers', 'Stack'],
    acceptance: 63,
    estimatedMinutes: 40,
  },
  {
    id: 'lc-median-two-sorted',
    title: 'Median of Two Sorted Arrays',
    platform: 'leetcode',
    difficulty: 'hard',
    topics: ['Arrays', 'Binary Search'],
    acceptance: 41,
    estimatedMinutes: 45,
  },
];

export const TOPICS_FIXTURE: string[] = [
  ...new Set(PROBLEMS_FIXTURE.flatMap((problem) => problem.topics)),
].sort();
