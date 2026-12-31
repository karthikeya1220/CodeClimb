import * as SQLite from 'expo-sqlite';

/** Single local database for the whole app. */
export const DATABASE_NAME = 'codeclimb.db';

/**
 * The subset of `SQLiteDatabase` this app actually uses.
 *
 * Production passes the real SQLite handle; tests pass an in-memory fake with
 * the same surface (expo-sqlite is native and cannot run under Jest).
 */
export type AppDatabase = Pick<
  SQLite.SQLiteDatabase,
  'runAsync' | 'getFirstAsync' | 'getAllAsync' | 'withTransactionAsync'
>;

const DATABASE_VERSION = 12;

/**
 * Runs before `SQLiteProvider` renders the app. Bump `DATABASE_VERSION` and add
 * a `current === n` branch for every future schema change.
 */
export async function migrateDatabase(db: SQLite.SQLiteDatabase): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;

  if (current >= DATABASE_VERSION) {
    return;
  }

  if (current === 0) {
    await db.execAsync(`
      PRAGMA journal_mode = 'wal';
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);
  }

  if (current <= 1) {
    // v2: offline server cache + pending-write queue (Task 002).
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS server_cache (
        user_id TEXT NOT NULL,
        entity TEXT NOT NULL CHECK (entity IN ('profile', 'accounts', 'goals')),
        payload TEXT NOT NULL,
        fetched_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (user_id, entity)
      );
      CREATE TABLE IF NOT EXISTS pending_ops (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('profile.update', 'account.upsert', 'account.delete', 'goals.replace')),
        payload TEXT NOT NULL,
        base_updated_at TEXT,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'synced', 'failed')),
        error TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS pending_ops_user_status_idx
        ON pending_ops (user_id, status);
    `);
  }

  if (current <= 2) {
    // v3: Codeforces public profile/rating/submission cache (Task 003).
    // Keyed by (user_id, handle_key) so switching accounts or handles never
    // leaks cached data.
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS codeforces_cache (
        user_id TEXT NOT NULL,
        handle_key TEXT NOT NULL,
        payload TEXT NOT NULL,
        last_synced_at TEXT NOT NULL,
        PRIMARY KEY (user_id, handle_key)
      );
    `);
  }

  if (current <= 3) {
    // v4: LeetCode public profile/stats/recent-accepted cache (Task 004).
    // Keyed by (user_id, username_key) to prevent cross-account leakage.
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS leetcode_cache (
        user_id TEXT NOT NULL,
        username_key TEXT NOT NULL,
        payload TEXT NOT NULL,
        last_synced_at TEXT NOT NULL,
        PRIMARY KEY (user_id, username_key)
      );
    `);
  }

  if (current <= 4) {
    // v5: CodeChef manual-entry statistics cache (Task 005).
    // Keyed by (user_id, username_key) to prevent cross-account leakage.
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS codechef_cache (
        user_id TEXT NOT NULL,
        username_key TEXT NOT NULL,
        payload TEXT NOT NULL,
        last_updated_at TEXT NOT NULL,
        PRIMARY KEY (user_id, username_key)
      );
    `);
  }

  if (current <= 5) {
    // v6: Public multi-platform contest calendar cache (Task 007.1).
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS contest_cache (
        platform TEXT PRIMARY KEY NOT NULL CHECK (platform IN ('codeforces', 'leetcode', 'codechef')),
        payload TEXT NOT NULL,
        fetched_at TEXT NOT NULL
      );
    `);
  }

  if (current <= 6) {
    // v7: Local contest reminders and notification preferences (Task 007.2).
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS contest_reminders (
        contest_key TEXT PRIMARY KEY NOT NULL,
        platform TEXT NOT NULL CHECK (platform IN ('codeforces', 'leetcode', 'codechef')),
        contest_id TEXT NOT NULL,
        contest_name TEXT NOT NULL,
        start_at_utc TEXT NOT NULL,
        lead_minutes INTEGER NOT NULL,
        notify_at_utc TEXT NOT NULL,
        notification_id TEXT NOT NULL,
        scheduled_at_utc TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS reminder_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
  }

  if (current <= 7) {
    // v8: Lightweight daily historical progress snapshots (Task 009).
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS progress_snapshots (
        user_id TEXT NOT NULL,
        platform TEXT NOT NULL CHECK (platform IN ('codeforces', 'leetcode', 'codechef')),
        snapshot_date TEXT NOT NULL,
        payload TEXT NOT NULL,
        captured_at TEXT NOT NULL,
        PRIMARY KEY (user_id, platform, snapshot_date)
      );
    `);
  }

  if (current <= 8) {
    // v9: Remove obsolete client-side cache tables after transitioning
    // CodeClimb to a dedicated LeetCode companion. All LeetCode, contest,
    // reminder, snapshot, settings, and offline-queue tables are preserved.
    await db.execAsync(`
      DROP TABLE IF EXISTS codeforces_cache;
      DROP TABLE IF EXISTS codechef_cache;
      DELETE FROM contest_cache WHERE platform != 'leetcode';
      DELETE FROM contest_reminders WHERE platform != 'leetcode';
    `);
  }

  if (current <= 9) {
    // v10: Local user-scoped daily checklist items (replaces sample fixture).
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS daily_checklist (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL,
        date_key TEXT NOT NULL,
        title TEXT NOT NULL,
        done INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS daily_checklist_user_date_idx
        ON daily_checklist (user_id, date_key);
    `);
  }

  if (current <= 10) {
    // v11: Persistent user-scoped upsolve/revision queue & dismissed recommendations.
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS upsolve_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL,
        title TEXT NOT NULL,
        difficulty TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
        note TEXT,
        due_date TEXT NOT NULL,
        review_round INTEGER NOT NULL DEFAULT 1,
        done INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS upsolve_items_user_idx
        ON upsolve_items (user_id, done, due_date);
      CREATE TABLE IF NOT EXISTS dismissed_recommendations (
        user_id TEXT NOT NULL,
        rec_id TEXT NOT NULL,
        dismissed_at TEXT NOT NULL,
        PRIMARY KEY (user_id, rec_id)
      );
    `);
  }

  if (current <= 11) {
    // v12: SM-2 spaced repetition columns on upsolve_items, focus sessions,
    // and contest pre-flight checklist state.
    await db.execAsync(`
      ALTER TABLE upsolve_items ADD COLUMN ease_factor REAL NOT NULL DEFAULT 2.5;
      ALTER TABLE upsolve_items ADD COLUMN interval_days INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE upsolve_items ADD COLUMN repetitions INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE upsolve_items ADD COLUMN last_reviewed_at TEXT;

      CREATE TABLE IF NOT EXISTS focus_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL,
        title TEXT NOT NULL,
        target_minutes INTEGER NOT NULL,
        elapsed_seconds INTEGER NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        outcome TEXT NOT NULL CHECK (outcome IN ('solved', 'partial', 'upsolve')),
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS focus_sessions_user_idx
        ON focus_sessions (user_id, created_at);

      CREATE TABLE IF NOT EXISTS contest_preflight (
        user_id TEXT NOT NULL,
        contest_id TEXT NOT NULL,
        item_key TEXT NOT NULL,
        done INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (user_id, contest_id, item_key)
      );
    `);
  }

  await db.execAsync(`PRAGMA user_version = ${DATABASE_VERSION}`);
}
