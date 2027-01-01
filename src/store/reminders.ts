import { create } from 'zustand';

import type { AppDatabase } from '@/db';
import {
  createExpoNotificationScheduler,
  type NotificationPermissionState,
  type NotificationScheduler,
} from '@/platforms/contests/notifications';
import {
  buildReminderContent,
  computeReminderTimeUtc,
  DEFAULT_REMINDER_SETTINGS,
  makeContestKey,
  type ContestReminder,
  type ReminderLeadMinutes,
  type ReminderSettings,
} from '@/platforms/contests/reminders';
import {
  deleteReminder,
  loadAllReminders,
  loadReminderSettings,
  saveReminder,
  saveReminderSettings,
} from '@/platforms/contests/reminders-cache';
import type { ContestFetchStatus, ContestItem, ContestSnapshot } from '@/platforms/contests/types';
import type { PlatformId } from '@/types';

type RemindersState = {
  settings: ReminderSettings;
  reminders: Record<string, ContestReminder>;
  permission: NotificationPermissionState;
  hydrated: boolean;
  error: string | null;

  hydrate: (db: AppDatabase) => Promise<void>;
  requestPermission: () => Promise<NotificationPermissionState>;
  updateSettings: (
    db: AppDatabase,
    patch: Partial<Omit<ReminderSettings, 'platforms'>> & {
      platforms?: Partial<ReminderSettings['platforms']>;
    },
  ) => Promise<void>;
  scheduleReminder: (
    db: AppDatabase,
    contest: ContestItem,
    leadMinutes?: ReminderLeadMinutes,
  ) => Promise<boolean>;
  cancelReminder: (db: AppDatabase, contestKey: string) => Promise<void>;
  /**
   * Reconciles persisted reminders against contest snapshots using explicit
   * fetch-result semantics:
   * - `ok` (including an authoritative empty list): reschedules changed
   *   contests and removes obsolete reminders.
   * - `cached`, `error`, `timeout`, `malformed`: preserves existing reminders.
   * - When `fetchStatus` is omitted, only non-empty snapshots are reconciled.
   */
  reconcileWithContests: (
    db: AppDatabase,
    snapshots: Partial<Record<PlatformId, ContestSnapshot>>,
    fetchStatus?: Partial<Record<PlatformId, ContestFetchStatus | 'idle'>>,
  ) => Promise<void>;
  clearError: () => void;
};

export interface RemindersStoreDeps {
  scheduler: NotificationScheduler;
  nowMs?: () => number;
}

export function createRemindersStore(deps: RemindersStoreDeps) {
  const { scheduler } = deps;
  const nowMs = deps.nowMs ?? (() => Date.now());

  return create<RemindersState>((set, get) => ({
    settings: DEFAULT_REMINDER_SETTINGS,
    reminders: {},
    permission: 'undetermined',
    hydrated: false,
    error: null,

    hydrate: async (db) => {
      try {
        const [settings, rows, permission] = await Promise.all([
          loadReminderSettings(db),
          loadAllReminders(db),
          scheduler.getPermissionStatus().catch(() => 'undetermined' as const),
        ]);

        let scheduledIds: Set<string> | null = null;
        if (permission === 'granted') {
          try {
            scheduledIds = new Set(await scheduler.listScheduledIds());
          } catch {
            scheduledIds = null;
          }
        }

        const now = nowMs();
        const valid: Record<string, ContestReminder> = {};

        for (const row of rows) {
          const notifyMs = Date.parse(row.notifyAtUtc);
          const isPast = !Number.isFinite(notifyMs) || notifyMs <= now;
          const missingFromOs = scheduledIds !== null && !scheduledIds.has(row.notificationId);

          // Expired reminders (or OS-scheduled ones that vanished while
          // permission is granted) are cleaned up. A denied permission does
          // NOT delete rows — they stay so re-granting can restore them.
          if (isPast || (permission === 'granted' && missingFromOs)) {
            await deleteReminder(db, row.contestKey);
            continue;
          }
          valid[row.contestKey] = row;
        }

        set({
          settings,
          reminders: valid,
          permission,
          hydrated: true,
          error: null,
        });
      } catch (cause) {
        set({
          hydrated: true,
          error: cause instanceof Error ? cause.message : 'Could not load contest reminders.',
        });
      }
    },

    requestPermission: async () => {
      const status = await scheduler.requestPermission();
      if (status === 'granted') {
        await scheduler.ensureChannel();
      }
      set({ permission: status });
      return status;
    },

    updateSettings: async (db, patch) => {
      const prev = get().settings;
      const next: ReminderSettings = {
        enabled: patch.enabled ?? prev.enabled,
        defaultLeadMinutes: patch.defaultLeadMinutes ?? prev.defaultLeadMinutes,
        platforms: {
          ...prev.platforms,
          ...(patch.platforms ?? {}),
        },
      };

      // Request permission only when the user explicitly turns reminders on.
      if (next.enabled && !prev.enabled) {
        const currentPerm = await scheduler.getPermissionStatus();
        const finalPerm =
          currentPerm === 'granted' ? currentPerm : await scheduler.requestPermission();
        set({ permission: finalPerm });
        if (finalPerm !== 'granted') {
          set({
            error: 'Notification permission was denied. Enable notifications in device settings.',
          });
          return;
        }
        await scheduler.ensureChannel();
      }

      await saveReminderSettings(db, next);
      set({ settings: next, error: null });

      // Cancel scheduled reminders when master toggle turns off or a platform is disabled.
      const toCancel = Object.values(get().reminders).filter(
        (reminder) => !next.enabled || !next.platforms[reminder.platform],
      );
      for (const reminder of toCancel) {
        await get().cancelReminder(db, reminder.contestKey);
      }
    },

    scheduleReminder: async (db, contest, requestedLead) => {
      const settings = get().settings;
      if (!settings.enabled) {
        set({ error: 'Enable contest reminders first.' });
        return false;
      }
      if (!settings.platforms[contest.platform]) {
        set({ error: `Reminders are disabled for ${contest.platform}.` });
        return false;
      }

      const leadMinutes = requestedLead ?? settings.defaultLeadMinutes;
      const notifyAtUtc = computeReminderTimeUtc(contest.startAtUtc, leadMinutes, nowMs());
      if (!notifyAtUtc) {
        set({
          error: 'Cannot schedule a reminder for a contest or reminder time in the past.',
        });
        return false;
      }

      // Check/request permission lazily on explicit scheduling action.
      let perm = await scheduler.getPermissionStatus();
      if (perm !== 'granted') {
        perm = await scheduler.requestPermission();
      }
      set({ permission: perm });
      if (perm !== 'granted') {
        set({
          error: 'Notification permission was denied. Enable notifications in device settings.',
        });
        return false;
      }

      await scheduler.ensureChannel();

      const contestKey = makeContestKey(contest.platform, contest.id);
      const existing = get().reminders[contestKey];
      // Prevent duplicate OS notifications when re-scheduling an existing reminder.
      if (
        existing &&
        existing.startAtUtc === contest.startAtUtc &&
        existing.leadMinutes === leadMinutes
      ) {
        return true;
      }

      const content = buildReminderContent(contest.platform, contest.name, leadMinutes, contest.id);
      let newNotificationId: string;
      try {
        newNotificationId = await scheduler.schedule({
          title: content.title,
          body: content.body,
          fireAtMs: Date.parse(notifyAtUtc),
          data: content.data,
        });
      } catch (cause) {
        // Scheduling failed: leave existing reminder record intact!
        set({
          error: cause instanceof Error ? cause.message : 'Could not schedule reminder.',
        });
        return false;
      }

      if (existing) {
        try {
          await scheduler.cancel(existing.notificationId);
        } catch {
          // Best-effort cleanup of replaced notification.
        }
      }

      const record: ContestReminder = {
        contestKey,
        platform: contest.platform,
        contestId: contest.id,
        contestName: contest.name,
        startAtUtc: contest.startAtUtc,
        leadMinutes,
        notifyAtUtc,
        notificationId: newNotificationId,
        scheduledAtUtc: new Date(nowMs()).toISOString(),
      };

      await saveReminder(db, record);
      set((state) => ({
        reminders: { ...state.reminders, [contestKey]: record },
        error: null,
      }));
      return true;
    },

    cancelReminder: async (db, contestKey) => {
      const existing = get().reminders[contestKey];
      if (!existing) return;

      try {
        await scheduler.cancel(existing.notificationId);
      } catch {
        // Still remove DB record so the UI doesn't stay stuck on a dead OS ID.
      }
      await deleteReminder(db, contestKey);
      set((state) => {
        const next = { ...state.reminders };
        delete next[contestKey];
        return { reminders: next };
      });
    },

    reconcileWithContests: async (db, snapshots, fetchStatus) => {
      const current = Object.values(get().reminders);
      for (const reminder of current) {
        const snapshot = snapshots[reminder.platform];
        if (!snapshot) continue;

        const status = fetchStatus?.[reminder.platform];
        if (fetchStatus !== undefined) {
          // Explicit status provided: reconcile ONLY on authoritative `ok`
          // (including an authoritative empty contest list).
          if (status !== 'ok') continue;
        } else if (snapshot.contests.length === 0) {
          // Conservative fallback when caller did not provide fetch status.
          continue;
        }

        const match = snapshot.contests.find((c) => c.id === reminder.contestId);
        if (!match) {
          // Contest was removed/cancelled from the authoritative refreshed feed.
          await get().cancelReminder(db, reminder.contestKey);
          continue;
        }

        if (match.startAtUtc !== reminder.startAtUtc || match.name !== reminder.contestName) {
          const newNotifyAt = computeReminderTimeUtc(
            match.startAtUtc,
            reminder.leadMinutes,
            nowMs(),
          );
          if (!newNotifyAt) {
            await get().cancelReminder(db, reminder.contestKey);
          } else {
            await get().scheduleReminder(db, match, reminder.leadMinutes);
          }
        }
      }
    },

    clearError: () => set({ error: null }),
  }));
}

export const useRemindersStore = createRemindersStore({
  scheduler: createExpoNotificationScheduler(),
});
