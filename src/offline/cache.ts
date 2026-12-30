import type { AppDatabase } from '@/db';

import type { PlatformAccount, Profile, UserGoal } from '@/types';

/**
 * SQLite-backed cache of the last-known server state, keyed by user so a
 * logout never leaks one account's data to the next sign-in.
 *
 * Reads follow cache-then-network: the UI shows this immediately and the
 * network result replaces it when it arrives.
 */

export type CacheEntity = 'profile' | 'accounts' | 'goals';

interface CacheRow {
  payload: string;
  fetched_at: string;
}

/** Writes the latest server snapshot for one entity. */
export async function saveCache(
  db: AppDatabase,
  userId: string,
  entity: CacheEntity,
  payload: unknown,
): Promise<void> {
  await db.runAsync(
    `INSERT INTO server_cache (user_id, entity, payload, fetched_at)
     VALUES (?, ?, ?, datetime('now'))
     ON CONFLICT(user_id, entity) DO UPDATE SET
       payload = excluded.payload,
       fetched_at = excluded.fetched_at`,
    userId,
    entity,
    JSON.stringify(payload),
  );
}

/** Reads a cached entity; `null` when nothing was cached for this user. */
async function readCache<T>(
  db: AppDatabase,
  userId: string,
  entity: CacheEntity,
): Promise<T | null> {
  const row = await db.getFirstAsync<CacheRow>(
    'SELECT payload, fetched_at FROM server_cache WHERE user_id = ? AND entity = ?',
    userId,
    entity,
  );
  if (!row) {
    return null;
  }
  try {
    return JSON.parse(row.payload) as T;
  } catch {
    // Corrupt cache entry: treat as a miss rather than crashing the UI.
    return null;
  }
}

export async function loadCachedProfile(db: AppDatabase, userId: string): Promise<Profile | null> {
  return readCache<Profile>(db, userId, 'profile');
}

export async function loadCachedAccounts(
  db: AppDatabase,
  userId: string,
): Promise<PlatformAccount[] | null> {
  return readCache<PlatformAccount[]>(db, userId, 'accounts');
}

export async function loadCachedGoals(db: AppDatabase, userId: string): Promise<UserGoal[] | null> {
  return readCache<UserGoal[]>(db, userId, 'goals');
}

/**
 * Removes every cached row for a user (called on sign-out so a different
 * account on the same device never sees stale data).
 */
export async function clearUserCache(db: AppDatabase, userId: string): Promise<void> {
  await db.runAsync('DELETE FROM server_cache WHERE user_id = ?', userId);
}
