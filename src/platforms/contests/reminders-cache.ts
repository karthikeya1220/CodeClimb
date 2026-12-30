import type { AppDatabase } from '@/db';
import {
  DEFAULT_REMINDER_SETTINGS,
  type ContestReminder,
  type ReminderLeadMinutes,
  type ReminderSettings,
} from './reminders';
import type { PlatformId } from '@/types';

interface ReminderRow {
  contest_key: string;
  platform: string;
  contest_id: string;
  contest_name: string;
  start_at_utc: string;
  lead_minutes: number;
  notify_at_utc: string;
  notification_id: string;
  scheduled_at_utc: string;
}

function toReminder(row: ReminderRow): ContestReminder {
  return {
    contestKey: row.contest_key,
    platform: row.platform as PlatformId,
    contestId: row.contest_id,
    contestName: row.contest_name,
    startAtUtc: row.start_at_utc,
    leadMinutes: row.lead_minutes as ReminderLeadMinutes,
    notifyAtUtc: row.notify_at_utc,
    notificationId: row.notification_id,
    scheduledAtUtc: row.scheduled_at_utc,
  };
}

export async function loadReminderSettings(db: AppDatabase): Promise<ReminderSettings> {
  const row = await db.getFirstAsync<{ payload: string }>(
    'SELECT payload FROM reminder_settings WHERE id = 1',
  );
  if (!row) return DEFAULT_REMINDER_SETTINGS;
  try {
    const parsed = JSON.parse(row.payload) as Partial<ReminderSettings>;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : false,
      defaultLeadMinutes:
        parsed.defaultLeadMinutes === 1440 ||
        parsed.defaultLeadMinutes === 60 ||
        parsed.defaultLeadMinutes === 15
          ? parsed.defaultLeadMinutes
          : 60,
      platforms: {
        codeforces:
          typeof parsed.platforms?.codeforces === 'boolean' ? parsed.platforms.codeforces : true,
        leetcode:
          typeof parsed.platforms?.leetcode === 'boolean' ? parsed.platforms.leetcode : true,
        codechef:
          typeof parsed.platforms?.codechef === 'boolean' ? parsed.platforms.codechef : true,
      },
    };
  } catch {
    return DEFAULT_REMINDER_SETTINGS;
  }
}

export async function saveReminderSettings(
  db: AppDatabase,
  settings: ReminderSettings,
): Promise<void> {
  await db.runAsync(
    `INSERT INTO reminder_settings (id, payload, updated_at)
     VALUES (1, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       payload = excluded.payload,
       updated_at = excluded.updated_at`,
    JSON.stringify(settings),
    new Date().toISOString(),
  );
}

export async function loadAllReminders(db: AppDatabase): Promise<ContestReminder[]> {
  const rows = await db.getAllAsync<ReminderRow>('SELECT * FROM contest_reminders');
  return rows.map(toReminder);
}

export async function saveReminder(db: AppDatabase, reminder: ContestReminder): Promise<void> {
  await db.runAsync(
    `INSERT INTO contest_reminders (
       contest_key, platform, contest_id, contest_name, start_at_utc,
       lead_minutes, notify_at_utc, notification_id, scheduled_at_utc
     )
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(contest_key) DO UPDATE SET
       contest_name = excluded.contest_name,
       start_at_utc = excluded.start_at_utc,
       lead_minutes = excluded.lead_minutes,
       notify_at_utc = excluded.notify_at_utc,
       notification_id = excluded.notification_id,
       scheduled_at_utc = excluded.scheduled_at_utc`,
    reminder.contestKey,
    reminder.platform,
    reminder.contestId,
    reminder.contestName,
    reminder.startAtUtc,
    reminder.leadMinutes,
    reminder.notifyAtUtc,
    reminder.notificationId,
    reminder.scheduledAtUtc,
  );
}

export async function deleteReminder(db: AppDatabase, contestKey: string): Promise<void> {
  await db.runAsync('DELETE FROM contest_reminders WHERE contest_key = ?', contestKey);
}
