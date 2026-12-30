import type { AppDatabase } from '@/db';
import { normalizeCodeChefUsername } from './normalize';
import type { CodeChefSnapshot } from './types';

interface CacheRow {
  payload: string;
  last_updated_at: string;
}

export async function saveCodeChefSnapshot(
  db: AppDatabase,
  userId: string,
  snapshot: CodeChefSnapshot,
): Promise<void> {
  await db.runAsync(
    `INSERT INTO codechef_cache (user_id, username_key, payload, last_updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id, username_key) DO UPDATE SET
       payload = excluded.payload,
       last_updated_at = excluded.last_updated_at`,
    userId,
    snapshot.usernameKey,
    JSON.stringify(snapshot),
    snapshot.lastUpdatedAt,
  );
}

export async function loadCodeChefSnapshot(
  db: AppDatabase,
  userId: string,
  username: string,
): Promise<CodeChefSnapshot | null> {
  const usernameKey = normalizeCodeChefUsername(username);
  const row = await db.getFirstAsync<CacheRow>(
    'SELECT payload, last_updated_at FROM codechef_cache WHERE user_id = ? AND username_key = ?',
    userId,
    usernameKey,
  );
  if (!row) {
    return null;
  }
  try {
    return JSON.parse(row.payload) as CodeChefSnapshot;
  } catch {
    return null;
  }
}

export async function clearCodeChefCache(
  db: AppDatabase,
  userId: string,
  username?: string,
): Promise<void> {
  if (username) {
    const usernameKey = normalizeCodeChefUsername(username);
    await db.runAsync(
      'DELETE FROM codechef_cache WHERE user_id = ? AND username_key = ?',
      userId,
      usernameKey,
    );
    return;
  }
  await db.runAsync('DELETE FROM codechef_cache WHERE user_id = ?', userId);
}
