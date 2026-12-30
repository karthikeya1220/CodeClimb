/**
 * In-memory stand-in for `expo-sqlite`'s `SQLiteDatabase`.
 *
 * `expo-sqlite` is a native module and cannot run under Jest, so the offline
 * layer is exercised against this fake instead. It implements exactly the SQL
 * statements issued by `src/db/index.ts` (v2), `src/offline/cache.ts` and
 * `src/offline/queue.ts`, with the same row shapes and affected-row semantics.
 *
 * If a query doesn't match a known pattern the fake throws — tests fail loudly
 * rather than silently passing against a no-op.
 */
export interface FakeDb {
  runAsync(
    sql: string,
    ...params: unknown[]
  ): Promise<{ lastInsertRowId: number; changes: number }>;
  getFirstAsync<T>(sql: string, ...params: unknown[]): Promise<T | null>;
  getAllAsync<T>(sql: string, ...params: unknown[]): Promise<T[]>;
  withTransactionAsync(fn: () => Promise<void>): Promise<void>;
  /** Test helper: raw row access for assertions. */
  _rows: {
    cache: Map<string, { payload: string; fetched_at: string }>;
    codeforces: Map<string, { payload: string; last_synced_at: string }>;
    leetcode: Map<string, { payload: string; last_synced_at: string }>;
    codechef: Map<string, { payload: string; last_updated_at: string }>;
    contests: Map<string, { payload: string; fetched_at: string }>;
    reminders: Map<string, Record<string, unknown>>;
    reminderSettings: { payload: string; updated_at: string } | null;
    snapshots: Map<string, Record<string, unknown>>;
    ops: OpRow[];
  };
}

interface OpRow {
  id: number;
  user_id: string;
  kind: string;
  payload: string;
  base_updated_at: string | null;
  status: string;
  error: string | null;
  created_at: string;
}

function now(): string {
  return new Date().toISOString();
}

export function createFakeDb(): FakeDb {
  const cache = new Map<string, { payload: string; fetched_at: string }>();
  const codeforces = new Map<string, { payload: string; last_synced_at: string }>();
  const leetcode = new Map<string, { payload: string; last_synced_at: string }>();
  const codechef = new Map<string, { payload: string; last_updated_at: string }>();
  const contests = new Map<string, { payload: string; fetched_at: string }>();
  const reminders = new Map<string, Record<string, unknown>>();
  let reminderSettings: { payload: string; updated_at: string } | null = null;
  const snapshots = new Map<string, Record<string, unknown>>();
  const ops: OpRow[] = [];
  let nextOpId = 1;

  const cacheKey = (userId: unknown, entity: unknown) => `${String(userId)}|${String(entity)}`;

  return {
    _rows: {
      cache,
      codeforces,
      leetcode,
      codechef,
      contests,
      reminders,
      get reminderSettings() {
        return reminderSettings;
      },
      snapshots,
      ops,
    },

    async runAsync(sql, ...params) {
      // --- server_cache upsert -------------------------------------------
      if (sql.includes('INSERT INTO server_cache')) {
        const [userId, entity, payload] = params as [string, string, string];
        cache.set(cacheKey(userId, entity), { payload, fetched_at: now() });
        return { lastInsertRowId: 0, changes: 1 };
      }

      // --- server_cache delete -------------------------------------------
      if (sql.includes('DELETE FROM server_cache WHERE user_id = ?')) {
        const [userId] = params as [string];
        let changes = 0;
        for (const key of [...cache.keys()]) {
          if (key.startsWith(`${userId}|`)) {
            cache.delete(key);
            changes += 1;
          }
        }
        return { lastInsertRowId: 0, changes };
      }

      // --- codeforces_cache upsert / delete ------------------------------
      if (sql.includes('INSERT INTO codeforces_cache')) {
        const [userId, handleKey, payload, lastSyncedAt] = params as [
          string,
          string,
          string,
          string,
        ];
        codeforces.set(cacheKey(userId, handleKey), { payload, last_synced_at: lastSyncedAt });
        return { lastInsertRowId: 0, changes: 1 };
      }

      if (sql.includes('DELETE FROM codeforces_cache WHERE user_id = ? AND handle_key = ?')) {
        const [userId, handleKey] = params as [string, string];
        const deleted = codeforces.delete(cacheKey(userId, handleKey));
        return { lastInsertRowId: 0, changes: deleted ? 1 : 0 };
      }

      if (sql.includes('DELETE FROM codeforces_cache WHERE user_id = ?')) {
        const [userId] = params as [string];
        let changes = 0;
        for (const key of [...codeforces.keys()]) {
          if (key.startsWith(`${userId}|`)) {
            codeforces.delete(key);
            changes += 1;
          }
        }
        return { lastInsertRowId: 0, changes };
      }

      // --- leetcode_cache upsert / delete --------------------------------
      if (sql.includes('INSERT INTO leetcode_cache')) {
        const [userId, usernameKey, payload, lastSyncedAt] = params as [
          string,
          string,
          string,
          string,
        ];
        leetcode.set(cacheKey(userId, usernameKey), { payload, last_synced_at: lastSyncedAt });
        return { lastInsertRowId: 0, changes: 1 };
      }

      if (sql.includes('DELETE FROM leetcode_cache WHERE user_id = ? AND username_key = ?')) {
        const [userId, usernameKey] = params as [string, string];
        const deleted = leetcode.delete(cacheKey(userId, usernameKey));
        return { lastInsertRowId: 0, changes: deleted ? 1 : 0 };
      }

      if (sql.includes('DELETE FROM leetcode_cache WHERE user_id = ?')) {
        const [userId] = params as [string];
        let changes = 0;
        for (const key of [...leetcode.keys()]) {
          if (key.startsWith(`${userId}|`)) {
            leetcode.delete(key);
            changes += 1;
          }
        }
        return { lastInsertRowId: 0, changes };
      }

      // --- codechef_cache upsert / delete --------------------------------
      if (sql.includes('INSERT INTO codechef_cache')) {
        const [userId, usernameKey, payload, lastUpdatedAt] = params as [
          string,
          string,
          string,
          string,
        ];
        codechef.set(cacheKey(userId, usernameKey), { payload, last_updated_at: lastUpdatedAt });
        return { lastInsertRowId: 0, changes: 1 };
      }

      if (sql.includes('DELETE FROM codechef_cache WHERE user_id = ? AND username_key = ?')) {
        const [userId, usernameKey] = params as [string, string];
        const deleted = codechef.delete(cacheKey(userId, usernameKey));
        return { lastInsertRowId: 0, changes: deleted ? 1 : 0 };
      }

      if (sql.includes('DELETE FROM codechef_cache WHERE user_id = ?')) {
        const [userId] = params as [string];
        let changes = 0;
        for (const key of [...codechef.keys()]) {
          if (key.startsWith(`${userId}|`)) {
            codechef.delete(key);
            changes += 1;
          }
        }
        return { lastInsertRowId: 0, changes };
      }

      // --- contest_cache upsert ------------------------------------------
      if (sql.includes('INSERT INTO contest_cache')) {
        const [platform, payload, fetchedAt] = params as [string, string, string];
        contests.set(platform, { payload, fetched_at: fetchedAt });
        return { lastInsertRowId: 0, changes: 1 };
      }

      // --- contest_reminders & reminder_settings -------------------------
      if (sql.includes('INSERT INTO reminder_settings')) {
        const [payload, updatedAt] = params as [string, string];
        reminderSettings = { payload, updated_at: updatedAt };
        return { lastInsertRowId: 1, changes: 1 };
      }

      if (sql.includes('INSERT INTO contest_reminders')) {
        const [
          contestKey,
          platform,
          contestId,
          contestName,
          startAtUtc,
          leadMinutes,
          notifyAtUtc,
          notificationId,
          scheduledAtUtc,
        ] = params as [string, string, string, string, string, number, string, string, string];
        reminders.set(contestKey, {
          contest_key: contestKey,
          platform,
          contest_id: contestId,
          contest_name: contestName,
          start_at_utc: startAtUtc,
          lead_minutes: leadMinutes,
          notify_at_utc: notifyAtUtc,
          notification_id: notificationId,
          scheduled_at_utc: scheduledAtUtc,
        });
        return { lastInsertRowId: 0, changes: 1 };
      }

      if (sql.includes('DELETE FROM contest_reminders WHERE contest_key = ?')) {
        const [contestKey] = params as [string];
        const deleted = reminders.delete(contestKey);
        return { lastInsertRowId: 0, changes: deleted ? 1 : 0 };
      }

      // --- progress_snapshots upsert -------------------------------------
      if (sql.includes('INSERT INTO progress_snapshots')) {
        const [userId, platform, snapshotDate, payload, capturedAt] = params as [
          string,
          string,
          string,
          string,
          string,
        ];
        snapshots.set(`${userId}|${platform}|${snapshotDate}`, {
          user_id: userId,
          platform,
          snapshot_date: snapshotDate,
          payload,
          captured_at: capturedAt,
        });
        return { lastInsertRowId: 0, changes: 1 };
      }

      // --- pending_ops insert --------------------------------------------
      if (sql.includes('INSERT INTO pending_ops')) {
        const [userId, kind, payload, baseUpdatedAt] = params as [
          string,
          string,
          string,
          string | null,
        ];
        const row: OpRow = {
          id: nextOpId++,
          user_id: userId,
          kind,
          payload,
          base_updated_at: baseUpdatedAt,
          status: 'pending',
          error: null,
          created_at: now(),
        };
        ops.push(row);
        return { lastInsertRowId: row.id, changes: 1 };
      }

      // --- pending_ops status updates -------------------------------------
      if (sql.includes("UPDATE pending_ops SET status = 'synced'")) {
        const [id] = params as [number];
        const row = ops.find((op) => op.id === id);
        if (row) {
          row.status = 'synced';
          row.error = null;
        }
        return { lastInsertRowId: 0, changes: row ? 1 : 0 };
      }

      if (sql.includes("UPDATE pending_ops SET status = 'failed'")) {
        const [error, id] = params as [string, number];
        const row = ops.find((op) => op.id === id);
        if (row) {
          row.status = 'failed';
          row.error = error;
        }
        return { lastInsertRowId: 0, changes: row ? 1 : 0 };
      }

      if (sql.includes("UPDATE pending_ops SET status = 'pending'")) {
        const [id] = params as [number];
        const row = ops.find((op) => op.id === id && op.status === 'failed');
        if (row) {
          row.status = 'pending';
          row.error = null;
        }
        return { lastInsertRowId: 0, changes: row ? 1 : 0 };
      }

      // --- pending_ops deletes --------------------------------------------
      if (sql.includes("DELETE FROM pending_ops WHERE user_id = ? AND status = 'synced'")) {
        const [userId] = params as [string];
        const before = ops.length;
        for (let i = ops.length - 1; i >= 0; i -= 1) {
          if (ops[i].user_id === userId && ops[i].status === 'synced') {
            ops.splice(i, 1);
          }
        }
        return { lastInsertRowId: 0, changes: before - ops.length };
      }

      if (sql.includes('DELETE FROM pending_ops WHERE user_id = ?')) {
        const [userId] = params as [string];
        const before = ops.length;
        for (let i = ops.length - 1; i >= 0; i -= 1) {
          if (ops[i].user_id === userId) {
            ops.splice(i, 1);
          }
        }
        return { lastInsertRowId: 0, changes: before - ops.length };
      }

      throw new Error(`FakeDb: unhandled runAsync SQL: ${sql}`);
    },

    async getFirstAsync<T>(sql: string, ...params: unknown[]): Promise<T | null> {
      // --- cache read ------------------------------------------------------
      if (sql.includes('FROM server_cache WHERE user_id = ? AND entity = ?')) {
        const [userId, entity] = params as [string, string];
        const row = cache.get(cacheKey(userId, entity));
        return row ? (row as unknown as T) : null;
      }

      // --- codeforces_cache read -------------------------------------------
      if (sql.includes('FROM codeforces_cache WHERE user_id = ? AND handle_key = ?')) {
        const [userId, handleKey] = params as [string, string];
        const row = codeforces.get(cacheKey(userId, handleKey));
        return row ? (row as unknown as T) : null;
      }

      // --- leetcode_cache read ---------------------------------------------
      if (sql.includes('FROM leetcode_cache WHERE user_id = ? AND username_key = ?')) {
        const [userId, usernameKey] = params as [string, string];
        const row = leetcode.get(cacheKey(userId, usernameKey));
        return row ? (row as unknown as T) : null;
      }

      // --- codechef_cache read ---------------------------------------------
      if (sql.includes('FROM codechef_cache WHERE user_id = ? AND username_key = ?')) {
        const [userId, usernameKey] = params as [string, string];
        const row = codechef.get(cacheKey(userId, usernameKey));
        return row ? (row as unknown as T) : null;
      }

      // --- contest_cache read ----------------------------------------------
      if (sql.includes('FROM contest_cache WHERE platform = ?')) {
        const [platform] = params as [string];
        const row = contests.get(platform);
        return row ? (row as unknown as T) : null;
      }

      // --- reminder_settings read ------------------------------------------
      if (sql.includes('FROM reminder_settings WHERE id = 1')) {
        return reminderSettings ? (reminderSettings as unknown as T) : null;
      }

      // --- pending_ops by id ----------------------------------------------
      if (sql.includes('SELECT * FROM pending_ops WHERE id = ?')) {
        const [id] = params as [number];
        const row = ops.find((op) => op.id === id);
        return row ? (row as unknown as T) : null;
      }

      // --- unsynced count --------------------------------------------------
      if (sql.includes('COUNT(*) AS n FROM pending_ops')) {
        const [userId] = params as [string];
        const n = ops.filter(
          (op) => op.user_id === userId && (op.status === 'pending' || op.status === 'failed'),
        ).length;
        return { n } as unknown as T;
      }

      // --- PRAGMA user_version (migrateDatabase) --------------------------
      if (sql.includes('PRAGMA user_version')) {
        return { user_version: 2 } as unknown as T;
      }

      throw new Error(`FakeDb: unhandled getFirstAsync SQL: ${sql}`);
    },

    async getAllAsync<T>(sql: string, ...params: unknown[]): Promise<T[]> {
      // --- contest_reminders list ------------------------------------------
      if (sql.includes('FROM contest_reminders')) {
        return [...reminders.values()] as unknown as T[];
      }

      // --- progress_snapshots list -----------------------------------------
      if (sql.includes('FROM progress_snapshots WHERE user_id = ? AND platform = ?')) {
        const [userId, platform] = params as [string, string];
        return [...snapshots.values()]
          .filter((r) => r.user_id === userId && r.platform === platform)
          .sort((a, b) =>
            String(a.snapshot_date).localeCompare(String(b.snapshot_date)),
          ) as unknown as T[];
      }

      if (sql.includes('FROM progress_snapshots WHERE user_id = ?')) {
        const [userId] = params as [string];
        return [...snapshots.values()]
          .filter((r) => r.user_id === userId)
          .sort((a, b) =>
            String(a.snapshot_date).localeCompare(String(b.snapshot_date)),
          ) as unknown as T[];
      }

      // --- pending_ops list ------------------------------------------------
      if (sql.includes('FROM pending_ops WHERE user_id = ? AND status = ?')) {
        const [userId, status] = params as [string, string];
        return ops
          .filter((op) => op.user_id === userId && op.status === status)
          .sort((a, b) => a.id - b.id) as unknown as T[];
      }

      if (sql.includes('FROM pending_ops WHERE user_id = ?')) {
        const [userId] = params as [string];
        return ops
          .filter((op) => op.user_id === userId)
          .sort((a, b) => a.id - b.id) as unknown as T[];
      }

      // --- settings read (Task 001 surface, if a test touches it) ---------
      if (sql.includes('FROM settings')) {
        return [] as unknown as T[];
      }

      throw new Error(`FakeDb: unhandled getAllAsync SQL: ${sql}`);
    },

    async withTransactionAsync(fn) {
      await fn();
    },
  };
}
