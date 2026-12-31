import type { AppDatabase } from '@/db';

export const PREFLIGHT_ITEMS = [
  { key: 'scratchpad', label: 'Scratchpad & pen ready' },
  { key: 'warmup', label: '5-min warm-up drill done' },
  { key: 'water', label: 'Water & quiet workspace' },
  { key: 'dnd', label: 'Phone notifications silenced' },
] as const;

export type PreflightKey = (typeof PREFLIGHT_ITEMS)[number]['key'];

export async function loadPreflightState(
  db: AppDatabase,
  userId: string,
  contestId: string,
): Promise<Set<string>> {
  const rows = await db.getAllAsync<{ item_key: string; done: number }>(
    'SELECT item_key, done FROM contest_preflight WHERE user_id = ? AND contest_id = ? AND done = 1',
    userId,
    contestId,
  );
  return new Set(rows.map((row) => row.item_key));
}

export async function togglePreflightItem(
  db: AppDatabase,
  userId: string,
  contestId: string,
  itemKey: string,
  done: boolean,
): Promise<void> {
  await db.runAsync(
    `INSERT INTO contest_preflight (user_id, contest_id, item_key, done, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(user_id, contest_id, item_key) DO UPDATE SET done = excluded.done, updated_at = excluded.updated_at`,
    userId,
    contestId,
    itemKey,
    done ? 1 : 0,
    new Date().toISOString(),
  );
}
