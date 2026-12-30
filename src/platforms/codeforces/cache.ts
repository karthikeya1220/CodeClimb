import type { AppDatabase } from '@/db';
import type { CodeforcesSnapshot } from '@/platforms/types';

interface CacheRow {
  payload: string;
  last_synced_at: string;
}

export async function saveCodeforcesSnapshot(
  db: AppDatabase,
  userId: string,
  snapshot: CodeforcesSnapshot,
): Promise<void> {
  await db.runAsync(
    `INSERT INTO codeforces_cache (user_id, handle_key, payload, last_synced_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id, handle_key) DO UPDATE SET
       payload = excluded.payload,
       last_synced_at = excluded.last_synced_at`,
    userId,
    snapshot.handleKey,
    JSON.stringify(snapshot),
    snapshot.lastSyncedAt,
  );
}

export async function loadCodeforcesSnapshot(
  db: AppDatabase,
  userId: string,
  handle: string,
): Promise<CodeforcesSnapshot | null> {
  const handleKey = handle.trim().toLowerCase();
  const row = await db.getFirstAsync<CacheRow>(
    'SELECT payload, last_synced_at FROM codeforces_cache WHERE user_id = ? AND handle_key = ?',
    userId,
    handleKey,
  );
  if (!row) {
    return null;
  }
  try {
    return JSON.parse(row.payload) as CodeforcesSnapshot;
  } catch {
    return null;
  }
}

export async function clearCodeforcesCache(
  db: AppDatabase,
  userId: string,
  handle?: string,
): Promise<void> {
  if (handle) {
    const handleKey = handle.trim().toLowerCase();
    await db.runAsync(
      'DELETE FROM codeforces_cache WHERE user_id = ? AND handle_key = ?',
      userId,
      handleKey,
    );
    return;
  }
  await db.runAsync('DELETE FROM codeforces_cache WHERE user_id = ?', userId);
}
