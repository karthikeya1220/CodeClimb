import type { AppDatabase } from '@/db';
import { normalizeLeetCodeUsername } from './normalize';
import type { LeetCodeSnapshot } from './types';

interface CacheRow {
  payload: string;
  last_synced_at: string;
}

export async function saveLeetCodeSnapshot(
  db: AppDatabase,
  userId: string,
  snapshot: LeetCodeSnapshot,
): Promise<void> {
  await db.runAsync(
    `INSERT INTO leetcode_cache (user_id, username_key, payload, last_synced_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id, username_key) DO UPDATE SET
       payload = excluded.payload,
       last_synced_at = excluded.last_synced_at`,
    userId,
    snapshot.usernameKey,
    JSON.stringify(snapshot),
    snapshot.lastSyncedAt,
  );
}

export async function loadLeetCodeSnapshot(
  db: AppDatabase,
  userId: string,
  username: string,
): Promise<LeetCodeSnapshot | null> {
  const usernameKey = normalizeLeetCodeUsername(username);
  const row = await db.getFirstAsync<CacheRow>(
    'SELECT payload, last_synced_at FROM leetcode_cache WHERE user_id = ? AND username_key = ?',
    userId,
    usernameKey,
  );
  if (!row) {
    return null;
  }
  try {
    return JSON.parse(row.payload) as LeetCodeSnapshot;
  } catch {
    return null;
  }
}

export async function clearLeetCodeCache(
  db: AppDatabase,
  userId: string,
  username?: string,
): Promise<void> {
  if (username) {
    const usernameKey = normalizeLeetCodeUsername(username);
    await db.runAsync(
      'DELETE FROM leetcode_cache WHERE user_id = ? AND username_key = ?',
      userId,
      usernameKey,
    );
    return;
  }
  await db.runAsync('DELETE FROM leetcode_cache WHERE user_id = ?', userId);
}
