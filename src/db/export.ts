import { loadProgressSnapshots, type ProgressSnapshotPayload } from '@/analytics/snapshots';
import type { AppDatabase } from '@/db';
import { loadDismissedRecs, loadUpsolveItems } from '@/db/upsolve';
import type { Difficulty, PlatformId } from '@/types';

interface ChecklistExportRow {
  date_key: string;
  title: string;
  done: number;
  created_at: string;
}

interface FocusExportRow {
  title: string;
  target_minutes: number;
  elapsed_seconds: number;
  attempts: number;
  outcome: string;
  created_at: string;
  laps_json: string | null;
}

interface NoteExportRow {
  problem_key: string;
  title: string;
  note: string;
  updated_at: string;
}

interface SolvedExportRow {
  slug: string;
  title: string;
  solved_at: string;
}

interface PreflightExportRow {
  contest_id: string;
  item_key: string;
}

interface SettingRow {
  key: string;
  value: string;
}

/**
 * Full user data export, including data that only lives on the device
 * (spaced-repetition queue, checklist, focus sessions, dismissals, preflight).
 * Returned plain JSON so the caller can share or store it.
 */
export interface UserDataExport {
  exportedAt: string;
  schemaVersion: 1;
  preferences: Record<string, string>;
  progressSnapshots: {
    platform: PlatformId;
    snapshotDate: string;
    payload: ProgressSnapshotPayload;
    capturedAt: string;
  }[];
  solvedProblems: { slug: string; title: string; solvedAt: string }[];
  reviewQueue: {
    title: string;
    difficulty: Difficulty;
    note: string | null;
    topic: string | null;
    dueDate: string;
    easeFactor: number;
    intervalDays: number;
    repetitions: number;
    lastReviewedAt: string | null;
    done: boolean;
    createdAt: string;
  }[];
  dailyChecklist: { dateKey: string; title: string; done: boolean; createdAt: string }[];
  focusSessions: {
    title: string;
    targetMinutes: number;
    elapsedSeconds: number;
    attempts: number;
    outcome: string;
    createdAt: string;
    laps: { atSeconds: number; label: string }[];
  }[];
  problemNotes: { problemKey: string; title: string; note: string; updatedAt: string }[];
  dismissedRecommendations: string[];
  contestPreflight: { contestId: string; itemKey: string }[];
}

function settingsFromRows(rows: SettingRow[]): Record<string, string> {
  return Object.fromEntries(rows.map((row) => [row.key, row.value]));
}

function parseLaps(raw: string | null): { atSeconds: number; label: string }[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is { atSeconds: number; label: string } =>
          !!item &&
          typeof item === 'object' &&
          typeof (item as { label?: unknown }).label === 'string' &&
          typeof (item as { atSeconds?: unknown }).atSeconds === 'number',
      )
      .map((item) => ({ atSeconds: Math.max(0, Math.round(item.atSeconds)), label: item.label }));
  } catch {
    return [];
  }
}

/** Reads all user-scoped local data for a full JSON export. */
export async function loadUserDataExport(
  db: AppDatabase,
  userId: string,
  nowMs = Date.now(),
): Promise<UserDataExport> {
  const [
    settingRows,
    snapshots,
    solvedRows,
    upsolveItems,
    checklistRows,
    focusRows,
    noteRows,
    dismissed,
    preflightRows,
  ] = await Promise.all([
    db.getAllAsync<SettingRow>('SELECT key, value FROM settings ORDER BY key ASC'),
    loadProgressSnapshots(db, userId),
    db.getAllAsync<SolvedExportRow>(
      'SELECT slug, title, solved_at FROM solved_problems WHERE user_id = ? ORDER BY solved_at DESC',
      userId,
    ),
    loadUpsolveItems(db, userId),
    db.getAllAsync<ChecklistExportRow>(
      'SELECT date_key, title, done, created_at FROM daily_checklist WHERE user_id = ? ORDER BY date_key ASC, id ASC',
      userId,
    ),
    db.getAllAsync<FocusExportRow>(
      'SELECT title, target_minutes, elapsed_seconds, attempts, outcome, created_at, laps_json FROM focus_sessions WHERE user_id = ? ORDER BY id ASC',
      userId,
    ),
    db.getAllAsync<NoteExportRow>(
      'SELECT problem_key, title, note, updated_at FROM problem_notes WHERE user_id = ? ORDER BY problem_key ASC',
      userId,
    ),
    loadDismissedRecs(db, userId),
    db.getAllAsync<PreflightExportRow>(
      'SELECT contest_id, item_key FROM contest_preflight WHERE user_id = ? AND done = 1 ORDER BY contest_id ASC, item_key ASC',
      userId,
    ),
  ]);

  return {
    exportedAt: new Date(nowMs).toISOString(),
    schemaVersion: 1,
    preferences: settingsFromRows(settingRows),
    progressSnapshots: snapshots.map((snapshot) => ({
      platform: snapshot.platform,
      snapshotDate: snapshot.snapshotDate,
      payload: snapshot.payload,
      capturedAt: snapshot.capturedAt,
    })),
    solvedProblems: solvedRows.map((row) => ({
      slug: row.slug,
      title: row.title,
      solvedAt: row.solved_at,
    })),
    reviewQueue: upsolveItems.map((item) => ({
      title: item.title,
      difficulty: item.difficulty,
      note: item.note,
      topic: item.topic,
      dueDate: item.dueDate,
      easeFactor: item.easeFactor,
      intervalDays: item.intervalDays,
      repetitions: item.repetitions,
      lastReviewedAt: item.lastReviewedAt,
      done: item.done,
      createdAt: item.createdAt,
    })),
    dailyChecklist: checklistRows.map((row) => ({
      dateKey: row.date_key,
      title: row.title,
      done: row.done === 1,
      createdAt: row.created_at,
    })),
    focusSessions: focusRows.map((row) => ({
      title: row.title,
      targetMinutes: row.target_minutes,
      elapsedSeconds: row.elapsed_seconds,
      attempts: row.attempts,
      outcome: row.outcome,
      createdAt: row.created_at,
      laps: parseLaps(row.laps_json),
    })),
    problemNotes: noteRows.map((row) => ({
      problemKey: row.problem_key,
      title: row.title,
      note: row.note,
      updatedAt: row.updated_at,
    })),
    dismissedRecommendations: dismissed,
    contestPreflight: preflightRows.map((row) => ({
      contestId: row.contest_id,
      itemKey: row.item_key,
    })),
  };
}
