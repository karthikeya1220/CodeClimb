/**
 * Normalized CodeChef types.
 *
 * CodeChef does not expose a public unauthenticated JSON API. To avoid fragile
 * HTML scraping or unofficial third-party proxies, Task 005 implements an
 * honest manual-entry fallback persisted locally in SQLite.
 */

export type CodeChefErrorKind = 'invalid_username' | 'unavailable' | 'validation_error';

export type CodeChefDataSource = 'manual';

export interface CodeChefManualStatsInput {
  rating?: number | null;
  highestRating?: number | null;
  stars?: number | null;
  globalRank?: number | null;
  countryRank?: number | null;
  totalSolved?: number | null;
}

export interface CodeChefSnapshot {
  /** Lowercase trimmed lookup key. */
  usernameKey: string;
  /** Username as entered by the user (trimmed). */
  username: string;
  source: CodeChefDataSource;
  rating: number | null;
  highestRating: number | null;
  stars: number | null;
  globalRank: number | null;
  countryRank: number | null;
  totalSolved: number | null;
  /** Always `false` until real server-side ownership proof exists. */
  ownershipVerified: false;
  /** ISO-8601 timestamp when the user last saved manual stats. */
  lastUpdatedAt: string;
}
