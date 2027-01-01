import type { AppDatabase } from '@/db';

export interface ChecklistItem {
  id: number;
  userId: string;
  dateKey: string;
  title: string;
  done: boolean;
  createdAt: string;
}

interface ChecklistRow {
  id: number;
  user_id: string;
  date_key: string;
  title: string;
  done: number;
  created_at: string;
}

export async function loadChecklistForDate(
  db: AppDatabase,
  userId: string,
  dateKey: string,
): Promise<ChecklistItem[]> {
  const rows = await db.getAllAsync<ChecklistRow>(
    'SELECT id, user_id, date_key, title, done, created_at FROM daily_checklist WHERE user_id = ? AND date_key = ? ORDER BY id ASC',
    userId,
    dateKey,
  );
  return rows.map((row) => ({
    id: row.id,
    userId: row.user_id,
    dateKey: row.date_key,
    title: row.title,
    done: row.done === 1,
    createdAt: row.created_at,
  }));
}

export async function addChecklistTask(
  db: AppDatabase,
  userId: string,
  dateKey: string,
  title: string,
  createdAt?: string,
): Promise<ChecklistItem> {
  const cleaned = title.trim();
  if (!cleaned) {
    throw new Error('Task title cannot be empty.');
  }
  const stampedAt = createdAt ?? new Date().toISOString();
  const result = await db.runAsync(
    'INSERT INTO daily_checklist (user_id, date_key, title, done, created_at) VALUES (?, ?, ?, 0, ?)',
    userId,
    dateKey,
    cleaned,
    stampedAt,
  );
  return {
    id: result.lastInsertRowId,
    userId,
    dateKey,
    title: cleaned,
    done: false,
    createdAt: stampedAt,
  };
}

export async function toggleChecklistTask(
  db: AppDatabase,
  userId: string,
  id: number,
  done: boolean,
): Promise<void> {
  await db.runAsync(
    'UPDATE daily_checklist SET done = ? WHERE id = ? AND user_id = ?',
    done ? 1 : 0,
    id,
    userId,
  );
}

export async function deleteChecklistTask(
  db: AppDatabase,
  userId: string,
  id: number,
): Promise<void> {
  await db.runAsync('DELETE FROM daily_checklist WHERE id = ? AND user_id = ?', id, userId);
}
