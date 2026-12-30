/**
 * Normalized LeetCode types.
 *
 * Kept separate from `src/platforms/types.ts` so the LeetCode adapter stays
 * independent from Codeforces.
 */

export type LeetCodeErrorKind =
  'invalid_username' | 'rate_limit' | 'timeout' | 'network' | 'api_error' | 'malformed';

export interface LeetCodeDifficultyCounts {
  total: number;
  easy: number;
  medium: number;
  hard: number;
}

export interface LeetCodeContestStats {
  rating: number | null;
  globalRanking: number | null;
  attendedContestsCount: number | null;
}

export interface LeetCodeRecentSubmission {
  id: string;
  title: string;
  titleSlug: string;
  /** ISO-8601 timestamp derived from Unix epoch seconds. */
  submittedAt: string;
}

export interface LeetCodeSnapshot {
  /** Lowercase trimmed lookup key. */
  usernameKey: string;
  /** Canonical username returned by LeetCode. */
  username: string;
  profileRanking: number | null;
  solved: LeetCodeDifficultyCounts;
  contest: LeetCodeContestStats;
  recentAccepted: LeetCodeRecentSubmission[];
  /**
   * ISO-8601 timestamp when the public profile lookup succeeded.
   * Profile existence is NOT proof of account ownership.
   */
  profileFetchedAt: string;
  lastSyncedAt: string;
}
