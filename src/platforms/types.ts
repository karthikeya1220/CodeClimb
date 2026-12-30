/**
 * Normalized data shapes for coding-platform integrations.
 *
 * Kept intentionally small and practical (Task 003 implements Codeforces only;
 * no speculative LeetCode/CodeChef stubs).
 */

export type CodeforcesErrorKind =
  'invalid_handle' | 'rate_limit' | 'timeout' | 'network' | 'api_error' | 'malformed';

export interface CodeforcesProfile {
  /** Canonical handle returned by Codeforces (preserves official casing). */
  handle: string;
  rating: number | null;
  maxRating: number | null;
  rank: string | null;
  maxRank: string | null;
  contribution: number;
  titlePhoto: string | null;
}

export interface NormalizedRatingEntry {
  contestId: number;
  contestName: string;
  rank: number;
  oldRating: number;
  newRating: number;
  /** ISO-8601 timestamp derived from ratingUpdateTimeSeconds. */
  updatedAt: string;
}

export interface NormalizedSubmission {
  submissionId: number;
  /** Stable identifier: `<contestId|problemsetName>-<index>`. */
  problemId: string;
  contestId: number | null;
  problemIndex: string;
  problemName: string;
  problemRating: number | null;
  tags: string[];
  /** ISO-8601 timestamp derived from creationTimeSeconds. */
  submittedAt: string;
  verdict: string | null;
  programmingLanguage: string;
}

export interface CodeforcesStats {
  currentRating: number | null;
  maxRating: number | null;
  currentRank: string | null;
  maxRank: string | null;
  ratedContests: number;
  totalSubmissions: number;
  acceptedSubmissions: number;
  failedAttempts: number;
  /** Deduplicated count of accepted problems by stable `problemId`. */
  uniqueSolvedCount: number;
  /** True when the submission fetch hit the page limit (history may be partial). */
  submissionsTruncated: boolean;
}

export interface CodeforcesSnapshot {
  /** Normalized handle requested by the user (lowercase trimmed key). */
  handleKey: string;
  profile: CodeforcesProfile;
  ratingHistory: NormalizedRatingEntry[];
  /** Recent submissions fetched from `user.status` (most recent first). */
  submissions: NormalizedSubmission[];
  /** Deduplicated list of unique accepted problems (most recently solved first). */
  solvedProblems: NormalizedSubmission[];
  stats: CodeforcesStats;
  /**
   * ISO-8601 timestamp when `user.info` confirmed this handle exists.
   * Handle existence is NOT proof of account ownership.
   */
  profileFetchedAt: string;
  /** ISO-8601 timestamp of the last fully successful sync. */
  lastSyncedAt: string;
}
