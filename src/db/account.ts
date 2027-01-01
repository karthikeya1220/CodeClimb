import type { AppDatabase } from '@/db';

/**
 * Removes every user-scoped row from local SQLite after the account has been
 * deleted on the server. Device-level data (settings, cached problem catalog)
 * is shared and stays; the scheduled contest reminders do not; they encode
 * which contests this account followed, so they go with it.
 *
 * Runs in one transaction so a partial wipe never leaves orphaned rows behind.
 */
export async function deleteLocalUserData(db: AppDatabase, userId: string): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM server_cache WHERE user_id = ?', userId);
    await db.runAsync('DELETE FROM pending_ops WHERE user_id = ?', userId);
    await db.runAsync('DELETE FROM leetcode_cache WHERE user_id = ?', userId);
    await db.runAsync('DELETE FROM progress_snapshots WHERE user_id = ?', userId);
    await db.runAsync('DELETE FROM daily_checklist WHERE user_id = ?', userId);
    await db.runAsync('DELETE FROM upsolve_items WHERE user_id = ?', userId);
    await db.runAsync('DELETE FROM dismissed_recommendations WHERE user_id = ?', userId);
    await db.runAsync('DELETE FROM focus_sessions WHERE user_id = ?', userId);
    await db.runAsync('DELETE FROM contest_preflight WHERE user_id = ?', userId);
    await db.runAsync('DELETE FROM solved_problems WHERE user_id = ?', userId);
    await db.runAsync('DELETE FROM problem_notes WHERE user_id = ?', userId);
    await db.runAsync('DELETE FROM contest_reminders');
    await db.runAsync('DELETE FROM reminder_settings');
  });
}
