import type { AppDatabase } from '@/db';

export interface ProblemNote {
  note: string;
  updatedAt: string;
}

/** Stable key for a problem title, case- and whitespace-insensitive. */
export function problemKey(title: string): string {
  return title.trim().toLowerCase().replace(/\s+/g, ' ');
}

export async function loadProblemNote(
  db: AppDatabase,
  userId: string,
  title: string,
): Promise<ProblemNote | null> {
  const key = problemKey(title);
  if (!key) return null;
  const row = await db.getFirstAsync<{ note: string; updated_at: string }>(
    'SELECT note, updated_at FROM problem_notes WHERE user_id = ? AND problem_key = ?',
    userId,
    key,
  );
  if (!row) return null;
  return { note: row.note, updatedAt: row.updated_at };
}

/**
 * Saves (or clears) a problem note. Returns the persisted `updatedAt`, or
 * null when the save was a no-op that deleted the row — callers must not
 * invent a timestamp the database never wrote.
 */
export async function saveProblemNote(
  db: AppDatabase,
  userId: string,
  title: string,
  note: string,
  updatedAt?: string,
): Promise<{ updatedAt: string | null }> {
  const cleanTitle = title.trim();
  const key = problemKey(cleanTitle);
  if (!key) return { updatedAt: null };
  const trimmedNote = note.trimEnd();
  if (trimmedNote.trim().length === 0) {
    await db.runAsync(
      'DELETE FROM problem_notes WHERE user_id = ? AND problem_key = ?',
      userId,
      key,
    );
    return { updatedAt: null };
  }
  const stampedAt = updatedAt ?? new Date().toISOString();
  await db.runAsync(
    `INSERT INTO problem_notes (user_id, problem_key, title, note, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(user_id, problem_key) DO UPDATE SET
       title = excluded.title,
       note = excluded.note,
       updated_at = excluded.updated_at`,
    userId,
    key,
    cleanTitle,
    trimmedNote,
    stampedAt,
  );
  return { updatedAt: stampedAt };
}
