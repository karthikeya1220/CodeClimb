import type { AppDatabase } from '@/db';
import { toLocalDateKey } from './engine';
import type { PlatformId } from '@/types';

export interface ProgressSnapshotPayload {
  totalSolved: number | null;
  rating: number | null;
  contests: number | null;
  easy?: number | null;
  medium?: number | null;
  hard?: number | null;
}

export interface ProgressSnapshotRecord {
  userId: string;
  platform: PlatformId;
  /** Local calendar date key (`YYYY-MM-DD`) — prevents duplicate daily snapshots. */
  snapshotDate: string;
  payload: ProgressSnapshotPayload;
  capturedAt: string;
}

interface SnapshotRow {
  user_id: string;
  platform: string;
  snapshot_date: string;
  payload: string;
  captured_at: string;
}

/**
 * Records at most one snapshot per `(user_id, platform, local_date)`.
 * Only call after a successful sync or manual save — never on failed refreshes.
 */
export async function recordProgressSnapshot(
  db: AppDatabase,
  userId: string,
  platform: PlatformId,
  payload: ProgressSnapshotPayload,
  nowMs = Date.now(),
): Promise<ProgressSnapshotRecord> {
  const snapshotDate = toLocalDateKey(nowMs);
  const capturedAt = new Date(nowMs).toISOString();

  await db.runAsync(
    `INSERT INTO progress_snapshots (user_id, platform, snapshot_date, payload, captured_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(user_id, platform, snapshot_date) DO UPDATE SET
       payload = excluded.payload,
       captured_at = excluded.captured_at`,
    userId,
    platform,
    snapshotDate,
    JSON.stringify(payload),
    capturedAt,
  );

  return { userId, platform, snapshotDate, payload, capturedAt };
}

export async function loadProgressSnapshots(
  db: AppDatabase,
  userId: string,
  platform?: PlatformId,
): Promise<ProgressSnapshotRecord[]> {
  const rows = platform
    ? await db.getAllAsync<SnapshotRow>(
        'SELECT * FROM progress_snapshots WHERE user_id = ? AND platform = ? ORDER BY snapshot_date ASC',
        userId,
        platform,
      )
    : await db.getAllAsync<SnapshotRow>(
        'SELECT * FROM progress_snapshots WHERE user_id = ? ORDER BY snapshot_date ASC',
        userId,
      );

  const records: ProgressSnapshotRecord[] = [];
  for (const row of rows) {
    try {
      records.push({
        userId: row.user_id,
        platform: row.platform as PlatformId,
        snapshotDate: row.snapshot_date,
        payload: JSON.parse(row.payload) as ProgressSnapshotPayload,
        capturedAt: row.captured_at,
      });
    } catch {
      // Skip corrupt rows safely.
    }
  }
  return records;
}
