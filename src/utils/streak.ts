import { toLocalDateKey } from '@/analytics/engine';

export interface StreakProtectionSummary {
  /** Earned freeze credits available (1 earned per 7 active days, capped at 3). */
  availableFreezes: number;
  /** Number of freezes automatically applied within the evaluated window. */
  usedFreezes: number;
  /** Date keys (`YYYY-MM-DD`) protected by a freeze or scheduled rest day. */
  protectedDates: Set<string>;
  /** Date keys that are scheduled weekly rest days (0 = Sun .. 6 = Sat). */
  restDates: Set<string>;
  /** Adjusted current streak counting active days while skipping rest/freeze days. */
  protectedStreak: number;
}

/**
 * Evaluates streak protection across a sorted list of local date keys.
 *
 * - Every 7 active days earns 1 freeze credit (max 3).
 * - Scheduled weekly `restDay` (`0` = Sun .. `6` = Sat) never breaks a streak
 *   and never consumes a freeze credit.
 * - Gaps on non-rest days consume a freeze credit if available.
 */
export function evaluateStreakProtection(
  activeDateKeys: Set<string>,
  restDay: number | null,
  windowDays = 14,
  nowMs = Date.now(),
): StreakProtectionSummary {
  const earned = Math.min(3, Math.floor(activeDateKeys.size / 7));
  let remaining = earned;
  let usedFreezes = 0;
  const protectedDates = new Set<string>();
  const restDates = new Set<string>();

  let streak = 0;
  let streakBroken = false;

  // Walk backwards from today. If today isn't active yet, don't break streak before today.
  for (let offset = 0; offset < windowDays; offset += 1) {
    const dayMs = nowMs - offset * 86_400_000;
    const key = toLocalDateKey(dayMs);
    const weekday = new Date(dayMs).getDay();
    const isRest = restDay !== null && weekday === restDay;

    if (isRest) {
      restDates.add(key);
      protectedDates.add(key);
      continue;
    }

    if (activeDateKeys.has(key)) {
      if (!streakBroken) {
        streak += 1;
      }
      continue;
    }

    // Today still in progress doesn't consume a freeze or break the streak.
    if (offset === 0) {
      continue;
    }

    if (!streakBroken && remaining > 0) {
      remaining -= 1;
      usedFreezes += 1;
      protectedDates.add(key);
    } else {
      streakBroken = true;
    }
  }

  return {
    availableFreezes: remaining,
    usedFreezes,
    protectedDates,
    restDates,
    protectedStreak: streak,
  };
}
