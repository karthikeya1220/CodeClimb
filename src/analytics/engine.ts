import type { LeetCodeSnapshot } from '@/platforms/leetcode/types';

export interface DailyActivityPoint {
  dateKey: string;
  label: string;
  uniqueSolved: number;
}

export interface ActivitySummary {
  hasSubmissionData: boolean;
  dailySeries: DailyActivityPoint[];
  weeklyUniqueSolved: number | null;
  activeDaysLast14: number | null;
  currentStreakDays: number | null;
  longestStreakDays: number | null;
}

export interface LeetCodeProgressResult {
  difficulty: { total: number; easy: number; medium: number; hard: number } | null;
  contest: {
    rating: number | null;
    globalRanking: number | null;
    attendedContestsCount: number | null;
  } | null;
  profileRanking: number | null;
  activity: ActivitySummary;
  limitations: string[];
}

const DAY_MS = 86_400_000;

export function toLocalDateKey(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addLocalDays(date: Date, delta: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + delta);
}

/**
 * Pure LeetCode-only progress & activity analytics.
 *
 * Honest scope:
 * - Uses device-local calendar days (DST-safe).
 * - Deduplicates accepted submissions by `titleSlug` per day.
 * - Never fabricates topic tags, failed attempts, or historical snapshots.
 */
export function computeLeetCodeProgress(input: {
  leetcode: LeetCodeSnapshot | null;
  nowMs?: number;
}): LeetCodeProgressResult {
  const nowMs = input.nowMs ?? Date.now();
  const lc = input.leetcode;

  const dailyUnique = new Map<string, Set<string>>();
  if (lc) {
    for (const sub of lc.recentAccepted) {
      const ms = Date.parse(sub.submittedAt);
      if (!Number.isFinite(ms)) continue;
      const key = toLocalDateKey(ms);
      const set = dailyUnique.get(key) ?? new Set<string>();
      set.add(sub.titleSlug);
      dailyUnique.set(key, set);
    }
  }

  const today = new Date(nowMs);
  const dailySeries: DailyActivityPoint[] = [];
  for (let i = 13; i >= 0; i -= 1) {
    const d = addLocalDays(today, -i);
    const key = toLocalDateKey(d.getTime());
    dailySeries.push({
      dateKey: key,
      label: d.toLocaleDateString(undefined, { weekday: 'short' }).slice(0, 1),
      uniqueSolved: dailyUnique.get(key)?.size ?? 0,
    });
  }

  const hasSubmissionData = lc !== null;
  let weeklyUniqueSolved: number | null = null;
  let activeDaysLast14: number | null = null;
  let currentStreakDays: number | null = null;
  let longestStreakDays: number | null = null;

  if (hasSubmissionData) {
    weeklyUniqueSolved = dailySeries.slice(-7).reduce((sum, p) => sum + p.uniqueSolved, 0);
    activeDaysLast14 = dailySeries.filter((p) => p.uniqueSolved > 0).length;

    let streak = 0;
    const todayKey = toLocalDateKey(today.getTime());
    const startOffset = (dailyUnique.get(todayKey)?.size ?? 0) > 0 ? 0 : -1;
    for (let offset = startOffset; ; offset -= 1) {
      const key = toLocalDateKey(addLocalDays(today, offset).getTime());
      if ((dailyUnique.get(key)?.size ?? 0) > 0) {
        streak += 1;
      } else {
        break;
      }
    }
    currentStreakDays = streak;

    const sortedActiveDates = [...dailyUnique.keys()].sort();
    let best = 0;
    let run = 0;
    let prevMidMs: number | null = null;
    for (const dateKey of sortedActiveDates) {
      const [y, m, d] = dateKey.split('-').map(Number);
      const midMs = new Date(y, m - 1, d, 12, 0, 0).getTime();
      if (prevMidMs !== null && Math.round((midMs - prevMidMs) / DAY_MS) === 1) {
        run += 1;
      } else {
        run = 1;
      }
      if (run > best) best = run;
      prevMidMs = midMs;
    }
    longestStreakDays = best;
  }

  const limitations: string[] = [];
  if (lc) {
    limitations.push(
      'Activity and streaks are computed from the latest 100 accepted submissions returned by LeetCode’s public GraphQL endpoint.',
    );
    limitations.push('Topic tags, failed attempts, and full rating history are not exposed.');
  }

  return {
    difficulty: lc ? { ...lc.solved } : null,
    contest: lc ? { ...lc.contest } : null,
    profileRanking: lc ? lc.profileRanking : null,
    activity: {
      hasSubmissionData,
      dailySeries,
      weeklyUniqueSolved,
      activeDaysLast14,
      currentStreakDays,
      longestStreakDays,
    },
    limitations,
  };
}
