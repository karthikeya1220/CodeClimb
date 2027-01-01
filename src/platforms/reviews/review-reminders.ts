import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { toLocalDateKey } from '@/analytics/engine';

/** Fixed identifier so rescheduling replaces the previous reminder. */
export const DUE_REVIEW_REMINDER_ID = 'codeclimb-due-review-reminder';
/** Local hour (24h clock) for the due-review reminder. */
export const DUE_REVIEW_PREFERRED_HOUR = 9;

export function buildDueReviewReminderContent(dueCount: number): {
  title: string;
  body: string;
  data: { route: string };
} {
  const count = Math.max(1, Math.round(dueCount));
  return {
    title: `${count} review${count === 1 ? '' : 's'} due today`,
    body: 'A short recall pass keeps the pattern fresh.',
    data: { route: '/practice' },
  };
}

/**
 * Next local-time occurrence of `hour:00` that is at least one minute away —
 * today if still ahead, otherwise tomorrow.
 */
export function computeNextDailyTrigger(hour: number, nowMs = Date.now()): Date {
  const clampedHour = Math.max(0, Math.min(23, Math.round(hour)));
  const target = new Date(nowMs);
  target.setHours(clampedHour, 0, 0, 0);
  if (target.getTime() <= nowMs + 60_000) {
    target.setDate(target.getDate() + 1);
  }
  return target;
}

/**
 * Schedules a REPEATING local reminder when SM-2 reviews are due. A DAILY
 * trigger keeps firing on mornings when the app was never opened (a one-shot
 * DATE would silently lapse), so callers pass the count due by the NEXT fire
 * — see `dueCountForNextReminder` — and re-arm on every app open to refresh
 * it. Cancels the previous schedule first; never requests permission here
 * (it is requested only from an explicit user toggle).
 */
export async function syncDueReviewReminder(input: {
  dueCount: number;
  enabled: boolean;
  preferredHour?: number;
}): Promise<boolean> {
  if (Platform.OS === 'web') {
    return false;
  }
  try {
    await Notifications.cancelScheduledNotificationAsync(DUE_REVIEW_REMINDER_ID).catch(
      () => undefined,
    );

    if (!input.enabled || input.dueCount <= 0) {
      return false;
    }

    const perms = await Notifications.getPermissionsAsync();
    if (!perms.granted) {
      return false;
    }

    const hour = Math.max(
      0,
      Math.min(23, Math.round(input.preferredHour ?? DUE_REVIEW_PREFERRED_HOUR)),
    );
    const content = buildDueReviewReminderContent(input.dueCount);
    await Notifications.scheduleNotificationAsync({
      identifier: DUE_REVIEW_REMINDER_ID,
      content: {
        title: content.title,
        body: content.body,
        data: content.data,
        sound: 'default',
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour,
        minute: 0,
      },
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * How many items will actually be due when the reminder next fires: items
 * with `dueDate` on or before the fire's local date key. Counting only what
 * is due right now would undercount items that come due overnight before the
 * morning fire.
 */
export function dueCountForNextReminder(
  items: readonly { done: boolean; dueDate: string }[],
  hour: number = DUE_REVIEW_PREFERRED_HOUR,
  nowMs = Date.now(),
): number {
  const fireKey = toLocalDateKey(computeNextDailyTrigger(hour, nowMs).getTime());
  return items.filter((item) => !item.done && item.dueDate <= fireKey).length;
}

export async function cancelDueReviewReminder(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await Notifications.cancelScheduledNotificationAsync(DUE_REVIEW_REMINDER_ID);
  } catch {
    // Non-fatal: reminder may not have been scheduled.
  }
}
