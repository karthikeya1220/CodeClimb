import type { PlatformId } from '@/types';

export type ContestPhase = 'upcoming' | 'ongoing' | 'past';

export type ContestDataSource = 'official_api' | 'unofficial_graphql' | 'unofficial_json';

export interface ContestItem {
  /** Stable platform-scoped ID (e.g. `2306`, `biweekly-contest-199`, `START272`). */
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
