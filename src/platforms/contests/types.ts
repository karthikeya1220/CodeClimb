import type { PlatformId } from '@/types';

export type ContestPhase = 'upcoming' | 'ongoing' | 'past';

export type ContestDataSource = 'official_api' | 'unofficial_graphql' | 'unofficial_json';

/**
 * Explicit outcome of the latest contest load attempt, used so reminder
 * reconciliation can distinguish an authoritative empty list (`ok`) from
 * stale cache (`cached`) or failures (`error`, `timeout`, `malformed`).
 */
export type ContestFetchStatus = 'ok' | 'cached' | 'error' | 'timeout' | 'malformed';

export interface ContestItem {
  /** Stable platform-scoped ID (e.g. `biweekly-contest-199`). */
  id: string;
  platform: PlatformId;
  name: string;
  /** UTC ISO-8601 start timestamp. */
  startAtUtc: string;
  /** UTC ISO-8601 end timestamp. */
  endAtUtc: string;
  durationSeconds: number;
  url: string | null;
  source: ContestDataSource;
  fetchedAt: string;
}

export interface ContestSnapshot {
  platform: PlatformId;
  source: ContestDataSource;
  contests: ContestItem[];
  fetchedAt: string;
}
