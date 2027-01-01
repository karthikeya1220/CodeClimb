import * as BackgroundTask from 'expo-background-task';
import * as SQLite from 'expo-sqlite';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import { recordProgressSnapshot } from '@/analytics/snapshots';
import { DATABASE_NAME, type AppDatabase, migrateDatabase } from '@/db';
import { recordSolvedProblems } from '@/db/catalog';
import { loadCachedAccounts } from '@/offline/cache';
import { getRemote } from '@/lib/remote-singleton';
import { fetchLeetCodeProfile } from '@/platforms/leetcode/api';
import { saveLeetCodeSnapshot } from '@/platforms/leetcode/cache';
import { buildLeetCodeSnapshot, normalizeLeetCodeUsername } from '@/platforms/leetcode/normalize';
import type { AuthUser } from '@/types';

export const BACKGROUND_SYNC_TASK = 'codeclimb-background-leetcode-sync';
/** Inexact interval in minutes; the OS decides when to wake the task. */
export const BACKGROUND_SYNC_INTERVAL_MINUTES = 240;

/**
 * Refreshes the cached LeetCode profile for the SIGNED-IN user (session is
 * persisted in AsyncStorage, so it is readable headless), saves the snapshot,
 * records today's progress snapshot, and accumulates solved problems. Runs
 * with no React state.
 *
 * Returns false when there is no session, no linked account, or no cached
 * account data for that user.
 */
export async function syncLeetCodeFromCache(
  db: AppDatabase,
  options: {
    fetchProfile?: typeof fetchLeetCodeProfile;
    getSessionUser?: () => Promise<AuthUser | null>;
    nowMs?: number;
  } = {},
): Promise<boolean> {
  // Never fall back to "most recently fetched accounts row": on a shared
  // device that can belong to a signed-out user and would write their
  // progress under this session's user.
  let sessionUser: AuthUser | null = null;
  try {
    sessionUser = await (options.getSessionUser ?? (() => getRemote().getSessionUser()))();
  } catch {
    return false; // No session / Supabase unconfigured — nothing to sync.
  }
  if (!sessionUser) return false;

  const accounts = await loadCachedAccounts(db, sessionUser.id);
  const account = accounts?.find((item) => item.platform === 'leetcode');
  if (!account) return false;

  const raw = await (options.fetchProfile ?? fetchLeetCodeProfile)(account.username);
  const nowMs = options.nowMs ?? Date.now();
  const snapshot = buildLeetCodeSnapshot({
    usernameKey: normalizeLeetCodeUsername(account.username),
    raw,
    nowIso: new Date(nowMs).toISOString(),
  });

  await saveLeetCodeSnapshot(db, sessionUser.id, snapshot);
  await recordProgressSnapshot(
    db,
    sessionUser.id,
    'leetcode',
    {
      totalSolved: snapshot.solved.total,
      rating: snapshot.contest.rating,
      contests: snapshot.contest.attendedContestsCount,
      easy: snapshot.solved.easy,
      medium: snapshot.solved.medium,
      hard: snapshot.solved.hard,
    },
    nowMs,
  );
  await recordSolvedProblems(db, sessionUser.id, snapshot.recentAccepted);
  return true;
}

if (Platform.OS !== 'web') {
  TaskManager.defineTask(BACKGROUND_SYNC_TASK, async () => {
    let db: SQLite.SQLiteDatabase | null = null;
    try {
      db = await SQLite.openDatabaseAsync(DATABASE_NAME);
      // The task can wake before the app has opened the DB since an update;
      // migrate first so queries never hit a stale schema.
      await migrateDatabase(db);
      await syncLeetCodeFromCache(db);
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch {
      return BackgroundTask.BackgroundTaskResult.Failed;
    } finally {
      if (db) {
        await db.closeAsync().catch(() => undefined);
      }
    }
  });
}

/** Registers the OS background task. Safe to call repeatedly. */
export async function registerBackgroundLeetCodeSync(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const status = await BackgroundTask.getStatusAsync();
    if (status === BackgroundTask.BackgroundTaskStatus.Restricted) return;
    const registered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_SYNC_TASK);
    if (registered) return;
    await BackgroundTask.registerTaskAsync(BACKGROUND_SYNC_TASK, {
      minimumInterval: BACKGROUND_SYNC_INTERVAL_MINUTES,
    });
  } catch {
    // Best-effort: background sync must never block the app.
  }
}

export async function unregisterBackgroundLeetCodeSync(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const registered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_SYNC_TASK);
    if (!registered) return;
    await BackgroundTask.unregisterTaskAsync(BACKGROUND_SYNC_TASK);
  } catch {
    // Best-effort.
  }
}
