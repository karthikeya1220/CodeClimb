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

const DATABASE_VERSION = 3;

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

  await db.execAsync(`PRAGMA user_version = ${DATABASE_VERSION}`);
}
