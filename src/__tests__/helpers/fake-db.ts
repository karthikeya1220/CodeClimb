/**
 * In-memory stand-in for `expo-sqlite`'s `SQLiteDatabase`.
 *
 * `expo-sqlite` is a native module and cannot run under Jest, so the offline
 * layer is exercised against this fake instead. It implements exactly the SQL
 * statements issued by `src/db/index.ts` (v9), `src/offline/cache.ts`,
 * `src/offline/queue.ts`, `src/platforms/leetcode/cache.ts`,
 * `src/platforms/contests/cache.ts`, `src/platforms/contests/reminders-cache.ts`,
 * and `src/analytics/snapshots.ts`.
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
    leetcode: Map<string, { payload: string; last_synced_at: string }>;
    contests: Map<string, { payload: string; fetched_at: string }>;
    reminders: Map<string, Record<string, unknown>>;
    reminderSettings: { payload: string; updated_at: string } | null;
    snapshots: Map<string, Record<string, unknown>>;
    checklist: ChecklistFakeRow[];
    upsolve: UpsolveFakeRow[];
    dismissed: Set<string>;
    focusSessions: FocusFakeRow[];
    preflight: Set<string>;
    ops: OpRow[];
  };
}

interface FocusFakeRow {
  id: number;
  user_id: string;
  title: string;
  target_minutes: number;
  elapsed_seconds: number;
  attempts: number;
  outcome: string;
  created_at: string;
}

interface UpsolveFakeRow {
  id: number;
  user_id: string;
  title: string;
  difficulty: string;
  note: string | null;
  due_date: string;
  review_round: number;
  ease_factor: number;
  interval_days: number;
  repetitions: number;
  last_reviewed_at: string | null;
  done: number;
  created_at: string;
}

interface ChecklistFakeRow {
  id: number;
  user_id: string;
  date_key: string;
  title: string;
  done: number;
  created_at: string;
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
  const leetcode = new Map<string, { payload: string; last_synced_at: string }>();
  const contests = new Map<string, { payload: string; fetched_at: string }>();
  const reminders = new Map<string, Record<string, unknown>>();
  let reminderSettings: { payload: string; updated_at: string } | null = null;
  const snapshots = new Map<string, Record<string, unknown>>();
  const checklist: ChecklistFakeRow[] = [];
  let nextChecklistId = 1;
  const upsolve: UpsolveFakeRow[] = [];
  let nextUpsolveId = 1;
  const dismissed = new Set<string>();
  const focusSessions: FocusFakeRow[] = [];
  let nextFocusId = 1;
  const preflight = new Set<string>();
  const ops: OpRow[] = [];
  let nextOpId = 1;

  const cacheKey = (userId: unknown, entity: unknown) => `${String(userId)}|${String(entity)}`;

  return {
    _rows: {
      cache,
      leetcode,
      contests,
      reminders,
      get reminderSettings() {
        return reminderSettings;
      },
      snapshots,
      checklist,
      upsolve,
      dismissed,
      focusSessions,
      preflight,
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

      // --- daily_checklist CRUD ------------------------------------------
      if (sql.includes('INSERT INTO daily_checklist')) {
        const [userId, dateKey, title, createdAt] = params as [string, string, string, string];
        const row: ChecklistFakeRow = {
          id: nextChecklistId++,
          user_id: userId,
          date_key: dateKey,
          title,
          done: 0,
          created_at: createdAt,
        };
        checklist.push(row);
        return { lastInsertRowId: row.id, changes: 1 };
      }

      if (sql.includes('UPDATE daily_checklist SET done = ?')) {
        const [done, id, userId] = params as [number, number, string];
        const row = checklist.find((item) => item.id === id && item.user_id === userId);
        if (row) row.done = done;
        return { lastInsertRowId: 0, changes: row ? 1 : 0 };
      }

      if (sql.includes('DELETE FROM daily_checklist WHERE id = ? AND user_id = ?')) {
        const [id, userId] = params as [number, string];
        const idx = checklist.findIndex((item) => item.id === id && item.user_id === userId);
        if (idx >= 0) checklist.splice(idx, 1);
        return { lastInsertRowId: 0, changes: idx >= 0 ? 1 : 0 };
      }

      // --- upsolve_items & dismissed_recommendations ---------------------
      if (sql.includes('INSERT INTO upsolve_items')) {
        const [userId, title, difficulty, note, dueDate, createdAt] = params as [
          string,
          string,
          string,
          string | null,
          string,
          string,
        ];
        const row: UpsolveFakeRow = {
          id: nextUpsolveId++,
          user_id: userId,
          title,
          difficulty,
          note,
          due_date: dueDate,
          review_round: 1,
          ease_factor: 2.5,
          interval_days: 1,
          repetitions: 0,
          last_reviewed_at: null,
          done: 0,
          created_at: createdAt,
        };
        upsolve.push(row);
        return { lastInsertRowId: row.id, changes: 1 };
      }

      if (sql.includes('UPDATE upsolve_items SET due_date = ?, review_round = ?')) {
        const [
          dueDate,
          reviewRound,
          easeFactor,
          intervalDays,
          repetitions,
          lastReviewedAt,
          id,
          userId,
        ] = params as [string, number, number, number, number, string, number, string];
        const row = upsolve.find((item) => item.id === id && item.user_id === userId);
        if (row) {
          row.due_date = dueDate;
          row.review_round = reviewRound;
          row.ease_factor = easeFactor;
          row.interval_days = intervalDays;
          row.repetitions = repetitions;
          row.last_reviewed_at = lastReviewedAt;
          row.done = 0;
        }
        return { lastInsertRowId: 0, changes: row ? 1 : 0 };
      }

      if (sql.includes('UPDATE upsolve_items SET due_date = ?, done = 0')) {
        const [dueDate, id, userId] = params as [string, number, string];
        const row = upsolve.find((item) => item.id === id && item.user_id === userId);
        if (row) {
          row.due_date = dueDate;
          row.done = 0;
        }
        return { lastInsertRowId: 0, changes: row ? 1 : 0 };
      }

      // --- focus_sessions CRUD -------------------------------------------
      if (sql.includes('INSERT INTO focus_sessions')) {
        const [userId, title, targetMinutes, elapsedSeconds, attempts, outcome, createdAt] =
          params as [string, string, number, number, number, string, string];
        const row: FocusFakeRow = {
          id: nextFocusId++,
          user_id: userId,
          title,
          target_minutes: targetMinutes,
          elapsed_seconds: elapsedSeconds,
          attempts,
          outcome,
          created_at: createdAt,
        };
        focusSessions.push(row);
        return { lastInsertRowId: row.id, changes: 1 };
      }

      // --- contest_preflight upsert --------------------------------------
      if (sql.includes('INSERT INTO contest_preflight')) {
        const [userId, contestId, itemKey, done] = params as [string, string, string, number];
        const key = `${userId}|${contestId}|${itemKey}`;
        if (done === 1) {
          preflight.add(key);
        } else {
          preflight.delete(key);
        }
        return { lastInsertRowId: 0, changes: 1 };
      }

      if (sql.includes('UPDATE upsolve_items SET done = ?')) {
        const [done, id, userId] = params as [number, number, string];
        const row = upsolve.find((item) => item.id === id && item.user_id === userId);
        if (row) row.done = done;
        return { lastInsertRowId: 0, changes: row ? 1 : 0 };
      }

      if (sql.includes('DELETE FROM upsolve_items WHERE id = ? AND user_id = ?')) {
        const [id, userId] = params as [number, string];
        const idx = upsolve.findIndex((item) => item.id === id && item.user_id === userId);
        if (idx >= 0) upsolve.splice(idx, 1);
        return { lastInsertRowId: 0, changes: idx >= 0 ? 1 : 0 };
      }

      if (sql.includes('INSERT INTO dismissed_recommendations')) {
        const [userId, recId] = params as [string, string];
        dismissed.add(`${userId}|${recId}`);
        return { lastInsertRowId: 0, changes: 1 };
      }

      if (sql.includes('DELETE FROM dismissed_recommendations WHERE user_id = ?')) {
        const [userId] = params as [string];
        let changes = 0;
        for (const key of [...dismissed]) {
          if (key.startsWith(`${userId}|`)) {
            dismissed.delete(key);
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
      if (sql.includes('FROM server_cache WHERE user_id = ? AND entity = ?')) {
        const [userId, entity] = params as [string, string];
        const row = cache.get(cacheKey(userId, entity));
        return row ? (row as unknown as T) : null;
      }

      if (sql.includes('FROM leetcode_cache WHERE user_id = ? AND username_key = ?')) {
        const [userId, usernameKey] = params as [string, string];
        const row = leetcode.get(cacheKey(userId, usernameKey));
        return row ? (row as unknown as T) : null;
      }

      if (sql.includes('FROM contest_cache WHERE platform = ?')) {
        const [platform] = params as [string];
        const row = contests.get(platform);
        return row ? (row as unknown as T) : null;
      }

      if (sql.includes('FROM reminder_settings WHERE id = 1')) {
        return reminderSettings ? (reminderSettings as unknown as T) : null;
      }

      if (sql.includes('SELECT * FROM pending_ops WHERE id = ?')) {
        const [id] = params as [number];
        const row = ops.find((op) => op.id === id);
        return row ? (row as unknown as T) : null;
      }

      if (sql.includes('COUNT(*) AS n FROM pending_ops')) {
        const [userId] = params as [string];
        const n = ops.filter(
          (op) => op.user_id === userId && (op.status === 'pending' || op.status === 'failed'),
        ).length;
        return { n } as unknown as T;
      }

      if (sql.includes('PRAGMA user_version')) {
        return { user_version: 12 } as unknown as T;
      }

      throw new Error(`FakeDb: unhandled getFirstAsync SQL: ${sql}`);
    },

    async getAllAsync<T>(sql: string, ...params: unknown[]): Promise<T[]> {
      if (sql.includes('FROM contest_reminders')) {
        return [...reminders.values()] as unknown as T[];
      }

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

      if (sql.includes('FROM daily_checklist WHERE user_id = ? AND date_key = ?')) {
        const [userId, dateKey] = params as [string, string];
        return checklist
          .filter((item) => item.user_id === userId && item.date_key === dateKey)
          .sort((a, b) => a.id - b.id) as unknown as T[];
      }

      if (sql.includes('FROM upsolve_items WHERE user_id = ?')) {
        const [userId] = params as [string];
        return upsolve
          .filter((item) => item.user_id === userId)
          .sort(
            (a, b) => a.done - b.done || a.due_date.localeCompare(b.due_date) || a.id - b.id,
          ) as unknown as T[];
      }

      if (sql.includes('FROM focus_sessions WHERE user_id = ?')) {
        const [userId, limit] = params as [string, number];
        return focusSessions
          .filter((item) => item.user_id === userId)
          .sort((a, b) => b.id - a.id)
          .slice(0, limit) as unknown as T[];
      }

      if (sql.includes('FROM contest_preflight WHERE user_id = ? AND contest_id = ?')) {
        const [userId, contestId] = params as [string, string];
        const prefix = `${userId}|${contestId}|`;
        return [...preflight]
          .filter((k) => k.startsWith(prefix))
          .map((k) => ({ item_key: k.slice(prefix.length), done: 1 })) as unknown as T[];
      }

      if (sql.includes('FROM dismissed_recommendations WHERE user_id = ?')) {
        const [userId] = params as [string];
        return [...dismissed]
          .filter((k) => k.startsWith(`${userId}|`))
          .map((k) => ({ rec_id: k.slice(userId.length + 1) })) as unknown as T[];
      }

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
