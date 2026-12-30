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
  const ops: OpRow[] = [];
  let nextOpId = 1;

  const cacheKey = (userId: unknown, entity: unknown) => `${String(userId)}|${String(entity)}`;

  return {
    _rows: { cache, codeforces, ops },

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
