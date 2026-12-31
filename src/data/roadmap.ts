import type { Difficulty } from '@/types';

export interface RoadmapProblem {
  slug: string;
  title: string;
  difficulty: Difficulty;
  url: string;
}

export interface RoadmapPattern {
  id: string;
  title: string;
  summary: string;
  problems: RoadmapProblem[];
}

function problem(slug: string, title: string, difficulty: Difficulty): RoadmapProblem {
  return {
    slug,
    title,
    difficulty,
    url: `https://leetcode.com/problems/${slug}/`,
  };
}

/**
 * Curated offline interview & contest pattern roadmap (30 classic LeetCode problems).
 * Completion is computed strictly from synced accepted submission slugs/titles.
 */
export const PATTERN_ROADMAP: RoadmapPattern[] = [
  {
    id: 'two-pointers',
    title: 'Two Pointers',
    summary: 'Converging bounds on sorted arrays and strings',
    problems: [
      problem('valid-palindrome', 'Valid Palindrome', 'easy'),
      problem('two-sum-ii-input-array-is-sorted', 'Two Sum II', 'medium'),
      problem('3sum', '3Sum', 'medium'),
      problem('container-with-most-water', 'Container With Most Water', 'medium'),
      problem('trapping-rain-water', 'Trapping Rain Water', 'hard'),
    ],
  },
  {
    id: 'sliding-window',
    title: 'Sliding Window',
    summary: 'Dynamic subarrays with O(n) expand/shrink invariants',
    problems: [
      problem('best-time-to-buy-and-sell-stock', 'Best Time to Buy and Sell Stock', 'easy'),
      problem(
        'longest-substring-without-repeating-characters',
        'Longest Substring Without Repeating Characters',
        'medium',
      ),
      problem('longest-repeating-character-replacement', 'Character Replacement', 'medium'),
      problem('permutation-in-string', 'Permutation in String', 'medium'),
      problem('minimum-window-substring', 'Minimum Window Substring', 'hard'),
    ],
  },
  {
    id: 'binary-search',
    title: 'Binary Search',
    summary: 'Monotonic search spaces & answer-space bisection',
    problems: [
      problem('binary-search', 'Binary Search', 'easy'),
      problem('search-in-rotated-sorted-array', 'Search in Rotated Sorted Array', 'medium'),
      problem('koko-eating-bananas', 'Koko Eating Bananas', 'medium'),
      problem('find-minimum-in-rotated-sorted-array', 'Find Minimum in Rotated Array', 'medium'),
      problem('median-of-two-sorted-arrays', 'Median of Two Sorted Arrays', 'hard'),
    ],
  },
  {
    id: 'monotonic-stack',
    title: 'Stack & Monotonic',
    summary: 'Next-greater queries and nested evaluation',
    problems: [
      problem('valid-parentheses', 'Valid Parentheses', 'easy'),
      problem('min-stack', 'Min Stack', 'medium'),
      problem('daily-temperatures', 'Daily Temperatures', 'medium'),
      problem('car-fleet', 'Car Fleet', 'medium'),
      problem('largest-rectangle-in-histogram', 'Largest Rectangle in Histogram', 'hard'),
    ],
  },
  {
    id: 'trees-graphs',
    title: 'Trees & Graphs',
    summary: 'DFS, BFS, topological sort, and shortest paths',
    problems: [
      problem('invert-binary-tree', 'Invert Binary Tree', 'easy'),
      problem('number-of-islands', 'Number of Islands', 'medium'),
      problem('course-schedule', 'Course Schedule', 'medium'),
      problem('lowest-common-ancestor-of-a-binary-tree', 'Lowest Common Ancestor', 'medium'),
      problem('word-ladder', 'Word Ladder', 'hard'),
    ],
  },
  {
    id: 'dynamic-programming',
    title: 'Dynamic Programming',
    summary: 'State transitions, memoization, and rolling arrays',
    problems: [
      problem('climbing-stairs', 'Climbing Stairs', 'easy'),
      problem('house-robber', 'House Robber', 'medium'),
      problem('coin-change', 'Coin Change', 'medium'),
      problem('longest-increasing-subsequence', 'Longest Increasing Subsequence', 'medium'),
      problem('edit-distance', 'Edit Distance', 'medium'),
    ],
  },
];

export interface RoadmapProgress {
  pattern: RoadmapPattern;
  solvedCount: number;
  totalCount: number;
  solvedSlugs: Set<string>;
  nextProblem: RoadmapProblem | null;
}

/**
 * Computes completion per pattern against the user's known accepted slugs/titles.
 */
export function evaluateRoadmapProgress(
  acceptedSlugs: Iterable<string>,
  acceptedTitles: Iterable<string>,
): RoadmapProgress[] {
  const slugSet = new Set<string>();
  for (const s of acceptedSlugs) {
    slugSet.add(s.trim().toLowerCase());
  }
  const titleSet = new Set<string>();
  for (const t of acceptedTitles) {
    titleSet.add(t.trim().toLowerCase());
  }

  return PATTERN_ROADMAP.map((pattern) => {
    const solvedSlugs = new Set<string>();
    let nextProblem: RoadmapProblem | null = null;

    for (const item of pattern.problems) {
      const matched =
        slugSet.has(item.slug.toLowerCase()) || titleSet.has(item.title.toLowerCase());
      if (matched) {
        solvedSlugs.add(item.slug);
      } else if (!nextProblem) {
        nextProblem = item;
      }
    }

    return {
      pattern,
      solvedCount: solvedSlugs.size,
      totalCount: pattern.problems.length,
      solvedSlugs,
      nextProblem,
    };
  });
}
