import {
  AndroidImportance,
  cancelScheduledNotificationAsync,
  getAllScheduledNotificationsAsync,
  getPermissionsAsync,
  requestPermissionsAsync,
  SchedulableTriggerInputTypes,
  scheduleNotificationAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
  type PermissionStatus,
} from 'expo-notifications';
import { Platform } from 'react-native';

export const CONTEST_REMINDER_CHANNEL_ID = 'contest-reminders';

export type NotificationPermissionState = 'granted' | 'denied' | 'undetermined';

export interface NotificationScheduler {
  getPermissionStatus(): Promise<NotificationPermissionState>;
  requestPermission(): Promise<NotificationPermissionState>;
  ensureChannel(): Promise<void>;
  schedule(params: {
    title: string;
    body: string;
    fireAtMs: number;
    data: Record<string, string>;
  }): Promise<string>;
  cancel(notificationId: string): Promise<void>;
  listScheduledIds(): Promise<string[]>;
}

function mapStatus(status: PermissionStatus): NotificationPermissionState {
  if (status === 'granted') return 'granted';
  if (status === 'denied') return 'denied';
  return 'undetermined';
}

/** Ensures foreground notifications appear cleanly without remote push tokens. */
export function configureNotificationHandler(): void {
  setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

export function createExpoNotificationScheduler(): NotificationScheduler {
  return {
    async getPermissionStatus() {
      const result = await getPermissionsAsync();
      return mapStatus(result.status);
    },

    async requestPermission() {
      const result = await requestPermissionsAsync();
      return mapStatus(result.status);
    },

    async ensureChannel() {
      if (Platform.OS === 'android') {
        try {
          await setNotificationChannelAsync(CONTEST_REMINDER_CHANNEL_ID, {
            name: 'Contest reminders',
            importance: AndroidImportance.HIGH,
          });
        } catch {
          // Known Expo Go / scoped Android channel-manager NPE on SDK 58:
          // do not fail reminder toggles with an unhandled rejection.
        }
      }
    },

    async schedule({ title, body, fireAtMs, data }) {
      const id = await scheduleNotificationAsync({
        content: {
          title,
          body,
          data,
          sound: 'default',
        },
        trigger: {
          type: SchedulableTriggerInputTypes.DATE,
          date: fireAtMs,
          ...(Platform.OS === 'android' ? { channelId: CONTEST_REMINDER_CHANNEL_ID } : {}),
        },
      });
      return id;
    },

    async cancel(notificationId) {
      await cancelScheduledNotificationAsync(notificationId);
    },

    async listScheduledIds() {
      const scheduled = await getAllScheduledNotificationsAsync();
      return scheduled.map((req) => req.identifier);
    },
  };
}
