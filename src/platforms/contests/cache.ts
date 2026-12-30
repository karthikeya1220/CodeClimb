import type { AppDatabase } from '@/db';
import type { ContestSnapshot } from './types';
import type { PlatformId } from '@/types';

/** Cache TTL: 30 minutes. */
export const CONTEST_CACHE_TTL_MS = 30 * 60 * 1000;

interface CacheRow {
  payload: string;
  fetched_at: string;
}

export function isContestCacheExpired(fetchedAtIso: string, nowMs = Date.now()): boolean {
  const fetchedMs = Date.parse(fetchedAtIso);
  if (!Number.isFinite(fetchedMs)) return true;
  return nowMs - fetchedMs >= CONTEST_CACHE_TTL_MS;
}

export async function saveContestSnapshot(
  db: AppDatabase,
  snapshot: ContestSnapshot,
): Promise<void> {
  await db.runAsync(
    `INSERT INTO contest_cache (platform, payload, fetched_at)
     VALUES (?, ?, ?)
     ON CONFLICT(platform) DO UPDATE SET
       payload = excluded.payload,
       fetched_at = excluded.fetched_at`,
    snapshot.platform,
    JSON.stringify(snapshot),
    snapshot.fetchedAt,
  );
}

export async function loadContestSnapshot(
  db: AppDatabase,
  platform: PlatformId,
): Promise<ContestSnapshot | null> {
  const row = await db.getFirstAsync<CacheRow>(
    'SELECT payload, fetched_at FROM contest_cache WHERE platform = ?',
    platform,
  );
  if (!row) return null;
  try {
    return JSON.parse(row.payload) as ContestSnapshot;
  } catch {
    return null;
  }
}
