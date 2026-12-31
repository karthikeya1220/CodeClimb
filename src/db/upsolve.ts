import { toLocalDateKey } from '@/analytics/engine';
import type { AppDatabase } from '@/db';
import type { Difficulty } from '@/types';
import { computeSm2, type Sm2Quality } from '@/utils/sm2';

export interface UpsolveItem {
  id: number;
  userId: string;
  title: string;
  difficulty: Difficulty;
  note: string | null;
  /** Local date key `YYYY-MM-DD`. */
  dueDate: string;
  reviewRound: number;
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  lastReviewedAt: string | null;
  done: boolean;
  createdAt: string;
}

interface UpsolveRow {
  id: number;
  user_id: string;
  title: string;
  difficulty: string;
  note: string | null;
  due_date: string;
  review_round: number;
  ease_factor?: number;
  interval_days?: number;
  repetitions?: number;
  last_reviewed_at?: string | null;
  done: number;
  created_at: string;
}

export async function loadUpsolveItems(db: AppDatabase, userId: string): Promise<UpsolveItem[]> {
  const rows = await db.getAllAsync<UpsolveRow>(
    'SELECT * FROM upsolve_items WHERE user_id = ? ORDER BY done ASC, due_date ASC, id ASC',
    userId,
  );
  return rows.map((row) => ({
    id: row.id,
    userId: row.user_id,
    title: row.title,
    difficulty: (row.difficulty as Difficulty) || 'medium',
    note: row.note,
    dueDate: row.due_date,
    reviewRound: row.review_round,
    easeFactor: typeof row.ease_factor === 'number' ? row.ease_factor : 2.5,
    intervalDays: typeof row.interval_days === 'number' ? row.interval_days : 1,
    repetitions: typeof row.repetitions === 'number' ? row.repetitions : 0,
    lastReviewedAt: row.last_reviewed_at ?? null,
    done: row.done === 1,
    createdAt: row.created_at,
  }));
}

export async function addUpsolveItem(
  db: AppDatabase,
  userId: string,
  input: {
    title: string;
    difficulty: Difficulty;
    note?: string;
    dueInDays?: number;
  },
  nowMs = Date.now(),
): Promise<UpsolveItem> {
  const title = input.title.trim();
  if (!title) {
    throw new Error('Problem title cannot be empty.');
  }
  const note = input.note?.trim() ? input.note.trim() : null;
  const dueMs = nowMs + Math.max(0, input.dueInDays ?? 0) * 86_400_000;
  const dueDate = toLocalDateKey(dueMs);
  const createdAt = new Date(nowMs).toISOString();

  const res = await db.runAsync(
    'INSERT INTO upsolve_items (user_id, title, difficulty, note, due_date, review_round, done, created_at) VALUES (?, ?, ?, ?, ?, 1, 0, ?)',
    userId,
    title,
    input.difficulty,
    note,
    dueDate,
    createdAt,
  );

  return {
    id: res.lastInsertRowId,
    userId,
    title,
    difficulty: input.difficulty,
    note,
    dueDate,
    reviewRound: 1,
    easeFactor: 2.5,
    intervalDays: 1,
    repetitions: 0,
    lastReviewedAt: null,
    done: false,
    createdAt,
  };
}

export async function toggleUpsolveDone(
  db: AppDatabase,
  userId: string,
  id: number,
  done: boolean,
): Promise<void> {
  await db.runAsync(
    'UPDATE upsolve_items SET done = ? WHERE id = ? AND user_id = ?',
    done ? 1 : 0,
    id,
    userId,
  );
}

/**
 * Applies an SM-2 recall rating to an upsolve item and schedules its next review.
 */
export async function reviewUpsolveItem(
  db: AppDatabase,
  userId: string,
  item: UpsolveItem,
  quality: Sm2Quality,
  nowMs = Date.now(),
): Promise<UpsolveItem> {
  const next = computeSm2(
    {
      easeFactor: item.easeFactor,
      intervalDays: item.intervalDays,
      repetitions: item.repetitions,
    },
    quality,
    nowMs,
  );
  const nextRound = item.reviewRound + 1;

  await db.runAsync(
    'UPDATE upsolve_items SET due_date = ?, review_round = ?, ease_factor = ?, interval_days = ?, repetitions = ?, last_reviewed_at = ?, done = 0 WHERE id = ? AND user_id = ?',
    next.dueDate,
    nextRound,
    next.easeFactor,
    next.intervalDays,
    next.repetitions,
    next.lastReviewedAt,
    item.id,
    userId,
  );

  return {
    ...item,
    dueDate: next.dueDate,
    reviewRound: nextRound,
    easeFactor: next.easeFactor,
    intervalDays: next.intervalDays,
    repetitions: next.repetitions,
    lastReviewedAt: next.lastReviewedAt,
    done: false,
  };
}

/** Snoozes an upsolve item by `days` (default +1d). */
export async function snoozeUpsolveItem(
  db: AppDatabase,
  userId: string,
  item: UpsolveItem,
  days = 1,
  nowMs = Date.now(),
): Promise<string> {
  const dueDate = toLocalDateKey(nowMs + Math.max(1, days) * 86_400_000);
  await db.runAsync(
    'UPDATE upsolve_items SET due_date = ?, done = 0 WHERE id = ? AND user_id = ?',
    dueDate,
    item.id,
    userId,
  );
  return dueDate;
}

export async function deleteUpsolveItem(
  db: AppDatabase,
  userId: string,
  id: number,
): Promise<void> {
  await db.runAsync('DELETE FROM upsolve_items WHERE id = ? AND user_id = ?', id, userId);
}

export async function loadDismissedRecs(db: AppDatabase, userId: string): Promise<string[]> {
  const rows = await db.getAllAsync<{ rec_id: string }>(
    'SELECT rec_id FROM dismissed_recommendations WHERE user_id = ?',
    userId,
  );
  return rows.map((row) => row.rec_id);
}

export async function dismissRec(db: AppDatabase, userId: string, recId: string): Promise<void> {
  await db.runAsync(
    'INSERT INTO dismissed_recommendations (user_id, rec_id, dismissed_at) VALUES (?, ?, ?) ON CONFLICT(user_id, rec_id) DO UPDATE SET dismissed_at = excluded.dismissed_at',
    userId,
    recId,
    new Date().toISOString(),
  );
}

export async function clearDismissedRecs(db: AppDatabase, userId: string): Promise<void> {
  await db.runAsync('DELETE FROM dismissed_recommendations WHERE user_id = ?', userId);
}
