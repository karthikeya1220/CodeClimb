import type { AppDatabase } from '@/db';

export type FocusOutcome = 'solved' | 'partial' | 'upsolve';

export interface FocusLap {
  atSeconds: number;
  label: string;
}

export interface FocusSessionRecord {
  id: number;
  userId: string;
  title: string;
  targetMinutes: number;
  elapsedSeconds: number;
  attempts: number;
  outcome: FocusOutcome;
  createdAt: string;
  /** Attempt laps captured during the session, oldest first. */
  laps: FocusLap[];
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
  laps_json?: string | null;
}

function parseLaps(raw: string | null | undefined): FocusLap[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is FocusLap =>
          !!item &&
          typeof item === 'object' &&
          typeof (item as FocusLap).label === 'string' &&
          typeof (item as FocusLap).atSeconds === 'number' &&
          Number.isFinite((item as FocusLap).atSeconds),
      )
      .map((item) => ({
        atSeconds: Math.max(0, Math.round(item.atSeconds)),
        label: item.label.slice(0, 40),
      }));
  } catch {
    return [];
  }
}

function toRecord(row: FocusRow): FocusSessionRecord {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    targetMinutes: row.target_minutes,
    elapsedSeconds: row.elapsed_seconds,
    attempts: row.attempts,
    outcome: (row.outcome as FocusOutcome) || 'partial',
    createdAt: row.created_at,
    laps: parseLaps(row.laps_json),
  };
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
    laps?: readonly FocusLap[];
    /** Original timestamp when restoring from a backup. */
    createdAt?: string;
  },
): Promise<FocusSessionRecord> {
  const title = input.title.trim() || 'Focus session';
  const createdAt = input.createdAt ?? new Date().toISOString();
  const laps = (input.laps ?? []).map((lap) => ({
    atSeconds: Math.max(0, Math.round(lap.atSeconds)),
    label: lap.label.slice(0, 40),
  }));
  const res = await db.runAsync(
    'INSERT INTO focus_sessions (user_id, title, target_minutes, elapsed_seconds, attempts, outcome, created_at, laps_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    userId,
    title,
    Math.max(1, Math.round(input.targetMinutes)),
    Math.max(0, Math.round(input.elapsedSeconds)),
    Math.max(0, Math.round(input.attempts)),
    input.outcome,
    createdAt,
    JSON.stringify(laps),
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
    laps,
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
  return rows.map(toRecord);
}

/** Loads attempt history for one problem title (case-insensitive). */
export async function loadFocusAttemptsByTitle(
  db: AppDatabase,
  userId: string,
  title: string,
  limit = 20,
): Promise<FocusSessionRecord[]> {
  const clean = title.trim();
  if (!clean) return [];
  const rows = await db.getAllAsync<FocusRow>(
    'SELECT * FROM focus_sessions WHERE user_id = ? AND LOWER(TRIM(title)) = LOWER(TRIM(?)) ORDER BY id DESC LIMIT ?',
    userId,
    clean,
    Math.max(1, limit),
  );
  return rows.map(toRecord);
}
