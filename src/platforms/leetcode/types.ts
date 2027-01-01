/**
 * Normalized LeetCode types for CodeClimb.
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

export interface LeetCodeContestHistoryEntry {
  contestSlug: string;
  title: string;
  /** ISO-8601 contest start timestamp. */
  startAtUtc: string;
  rating: number;
  ranking: number | null;
  problemsSolved: number | null;
  totalProblems: number | null;
  finishTimeSeconds: number | null;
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
  /** Attended contest rating history (oldest first). Absent on old caches. */
  contestHistory?: LeetCodeContestHistoryEntry[];
  recentAccepted: LeetCodeRecentSubmission[];
  /**
   * ISO-8601 timestamp when the public profile lookup succeeded.
   * Profile existence is NOT proof of account ownership.
   */
  profileFetchedAt: string;
  lastSyncedAt: string;
}
