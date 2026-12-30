import type { PlatformId } from '@/types';

export type ReminderLeadMinutes = 1440 | 60 | 15;

export const REMINDER_LEAD_OPTIONS: readonly { minutes: ReminderLeadMinutes; label: string }[] = [
  { minutes: 1440, label: '24h before' },
  { minutes: 60, label: '1h before' },
  { minutes: 15, label: '15m before' },
];

export interface ReminderSettings {
  enabled: boolean;
  defaultLeadMinutes: ReminderLeadMinutes;
  platforms: Record<PlatformId, boolean>;
}

export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = {
  enabled: false,
  defaultLeadMinutes: 60,
  platforms: {
    codeforces: true,
    leetcode: true,
    codechef: true,
  },
};

export interface ContestReminder {
  /** `${platform}:${contestId}` */
  contestKey: string;
  platform: PlatformId;
  contestId: string;
  contestName: string;
  /** UTC ISO-8601 contest start time. */
  startAtUtc: string;
  leadMinutes: ReminderLeadMinutes;
  /** UTC ISO-8601 scheduled notification time. */
  notifyAtUtc: string;
  /** OS-returned notification identifier. */
  notificationId: string;
  /** UTC ISO-8601 time when this reminder was scheduled. */
  scheduledAtUtc: string;
}

export function makeContestKey(platform: PlatformId, contestId: string): string {
  return `${platform}:${contestId}`;
}

export function formatReminderLead(leadMinutes: ReminderLeadMinutes): string {
  switch (leadMinutes) {
    case 1440:
      return '24 hours';
    case 60:
      return '1 hour';
    case 15:
      return '15 minutes';
  }
}

function platformDisplayName(platform: PlatformId): string {
  switch (platform) {
    case 'codeforces':
      return 'Codeforces';
    case 'leetcode':
      return 'LeetCode';
    case 'codechef':
      return 'CodeChef';
  }
}

/**
 * Computes the UTC trigger ISO timestamp for a reminder, or `null` if:
 * - the contest start timestamp is invalid,
 * - the contest has already started (ongoing or past), or
 * - the calculated reminder time is already in the past.
 */
export function computeReminderTimeUtc(
  startAtUtc: string,
  leadMinutes: ReminderLeadMinutes,
  nowMs = Date.now(),
): string | null {
  const startMs = Date.parse(startAtUtc);
  if (!Number.isFinite(startMs) || startMs <= nowMs) {
    return null;
  }
  const notifyMs = startMs - leadMinutes * 60_000;
  if (!Number.isFinite(notifyMs) || notifyMs <= nowMs) {
    return null;
  }
  return new Date(notifyMs).toISOString();
}

export function buildReminderContent(
  platform: PlatformId,
  contestName: string,
  leadMinutes: ReminderLeadMinutes,
  contestId: string,
): {
  title: string;
  body: string;
  data: { route: string; platform: PlatformId; contestId: string };
} {
  return {
    title: 'Contest starting soon',
    body: `${platformDisplayName(platform)}: ${contestName} — starts in ${formatReminderLead(leadMinutes)}.`,
    data: {
      route: '/contests',
      platform,
      contestId,
    },
  };
}
