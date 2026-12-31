import type { AppDatabase } from '@/db';

export type FocusOutcome = 'solved' | 'partial' | 'upsolve';

export interface FocusSessionRecord {
  id: number;
  userId: string;
  title: string;
  targetMinutes: number;
  elapsedSeconds: number;
  attempts: number;
  outcome: FocusOutcome;
  createdAt: string;
}

interface FocusRow {
  id: number;
  user_id: string;
  title: string;
  target_minutes: number;
  elapsed_seconds: number;
  attempts: number;
  outcome: string;
  created_at: string;
}

export async function saveFocusSession(
  db: AppDatabase,
  userId: string,
  input: {
    title: string;
    targetMinutes: number;
    elapsedSeconds: number;
    attempts: number;
    outcome: FocusOutcome;
  },
): Promise<FocusSessionRecord> {
  const title = input.title.trim() || 'Focus session';
  const createdAt = new Date().toISOString();
  const res = await db.runAsync(
    'INSERT INTO focus_sessions (user_id, title, target_minutes, elapsed_seconds, attempts, outcome, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    userId,
    title,
    Math.max(1, Math.round(input.targetMinutes)),
    Math.max(0, Math.round(input.elapsedSeconds)),
    Math.max(0, Math.round(input.attempts)),
    input.outcome,
    createdAt,
  );

  return {
    id: res.lastInsertRowId,
    userId,
    title,
    targetMinutes: Math.max(1, Math.round(input.targetMinutes)),
    elapsedSeconds: Math.max(0, Math.round(input.elapsedSeconds)),
    attempts: Math.max(0, Math.round(input.attempts)),
    outcome: input.outcome,
    createdAt,
  };
}

export async function loadRecentFocusSessions(
  db: AppDatabase,
  userId: string,
  limit = 10,
): Promise<FocusSessionRecord[]> {
  const rows = await db.getAllAsync<FocusRow>(
    'SELECT * FROM focus_sessions WHERE user_id = ? ORDER BY id DESC LIMIT ?',
    userId,
    Math.max(1, limit),
  );
  return rows.map((row) => ({
    id: row.id,
    userId: row.user_id,
    title: row.title,
    targetMinutes: row.target_minutes,
    elapsedSeconds: row.elapsed_seconds,
    attempts: row.attempts,
    outcome: (row.outcome as FocusOutcome) || 'partial',
    createdAt: row.created_at,
  }));
}
