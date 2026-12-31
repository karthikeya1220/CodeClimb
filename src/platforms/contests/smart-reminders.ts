import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

const SMART_REMINDER_ID = 'codeclimb-smart-daily-nudge';

/**
 * Schedules a single adaptive daily practice nudge using local notifications.
 * Automatically replaces any previous smart nudge to avoid duplicates.
 */
export async function syncSmartDailyReminder(input: {
  enabled: boolean;
  goalMetToday: boolean;
  preferredHour?: number;
  dailyGoal: number;
}): Promise<boolean> {
  if (Platform.OS === 'web') {
    return false;
  }

  try {
    await Notifications.cancelScheduledNotificationAsync(SMART_REMINDER_ID).catch(() => undefined);

    if (!input.enabled || input.goalMetToday) {
      return false;
    }

    const perms = await Notifications.getPermissionsAsync();
    if (!perms.granted) {
      return false;
    }

    const hour = Math.max(7, Math.min(22, input.preferredHour ?? 19));
    const now = new Date();
    const target = new Date();
    target.setHours(hour, 0, 0, 0);

    // If preferred hour already passed today, schedule for tomorrow.
    if (target.getTime() <= now.getTime() + 60_000) {
      target.setDate(target.getDate() + 1);
    }

    await Notifications.scheduleNotificationAsync({
      identifier: SMART_REMINDER_ID,
      content: {
        title: 'Keep your CodeClimb streak alive',
        body: `Your daily target is ${input.dailyGoal} problem${input.dailyGoal === 1 ? '' : 's'}. One focused session keeps momentum strong.`,
        data: { route: '/practice' },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: target,
      },
    });
    return true;
  } catch {
    return false;
  }
}

export async function cancelSmartDailyReminder(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await Notifications.cancelScheduledNotificationAsync(SMART_REMINDER_ID);
  } catch {
    // Non-fatal: reminder may not have been scheduled.
  }
}
