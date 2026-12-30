import type { CodeChefSnapshot } from '@/platforms/codechef/types';
import type { LeetCodeSnapshot } from '@/platforms/leetcode/types';
import type { CodeforcesSnapshot } from '@/platforms/types';

export type SkillEstimate =
  'consistent' | 'improving' | 'developing' | 'needs_practice' | 'insufficient_data';

export interface TopicAnalyticsRow {
  topic: string;
  attemptedProblems: number;
  acceptedProblems: number;
  acceptedSubmissions: number;
  failedSubmissions: number;
  /** Ratio in [0, 1] across decisive submissions (OK + non-TESTING failures). */
  acceptanceRate: number | null;
  lastActivityAt: string | null;
  /** Estimate only — NOT an objective skill measurement. */
  classification: SkillEstimate;
}

export interface DifficultyBandRow {
  label: string;
  attemptedProblems: number;
  acceptedProblems: number;
}

export interface DailyActivityPoint {
  dateKey: string;
  label: string;
  uniqueSolved: number;
  acceptedSubmissions: number;
}

export interface ActivitySummary {
  hasSubmissionData: boolean;
  dailySeries: DailyActivityPoint[];
  weeklyUniqueSolved: number | null;
  activeDaysLast14: number | null;
  currentStreakDays: number | null;
  longestStreakDays: number | null;
}

export interface SkillAnalyticsResult {
  topics: TopicAnalyticsRow[];
  cfDifficultyBands: DifficultyBandRow[];
  lcDifficulty: { total: number; easy: number; medium: number; hard: number } | null;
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
 * Documented topic skill-estimate thresholds (never inferred from <3 problems):
 * - `insufficient_data`: attemptedProblems < 3
 * - `needs_practice`:    attemptedProblems >= 3 && (acceptedProblems === 0 || acceptanceRate < 0.45)
 * - `consistent`:        attemptedProblems >= 5 && acceptanceRate >= 0.70
 * - `improving`:         attemptedProblems >= 3 && acceptanceRate >= 0.50
 * - `developing`:        otherwise
 */
export function classifyTopicEstimate(
  attemptedProblems: number,
  acceptedProblems: number,
  acceptanceRate: number | null,
): SkillEstimate {
  if (attemptedProblems < 3 || acceptanceRate === null) {
    return 'insufficient_data';
  }
  if (acceptedProblems === 0 || acceptanceRate < 0.45) {
    return 'needs_practice';
  }
  if (attemptedProblems >= 5 && acceptanceRate >= 0.7) {
    return 'consistent';
  }
  if (acceptanceRate >= 0.5) {
    return 'improving';
  }
  return 'developing';
}

export function codeforcesRatingBand(rating: number | null): string {
  if (rating === null || !Number.isFinite(rating)) return 'Unrated';
  if (rating < 1000) return '800–999';
  if (rating < 1200) return '1000–1199';
  if (rating < 1400) return '1200–1399';
  if (rating < 1600) return '1400–1599';
  if (rating < 1900) return '1600–1899';
  return '1900+';
}

const BAND_ORDER = [
  '800–999',
  '1000–1199',
  '1200–1399',
  '1400–1599',
  '1600–1899',
  '1900+',
  'Unrated',
];

export function computeSkillAnalytics(input: {
  codeforces: CodeforcesSnapshot | null;
  leetcode: LeetCodeSnapshot | null;
  codechef: CodeChefSnapshot | null;
  nowMs?: number;
}): SkillAnalyticsResult {
  const nowMs = input.nowMs ?? Date.now();
  const cf = input.codeforces;
  const lc = input.leetcode;

  /* ---------------------------------------------------------------- */
  /* 1. Codeforces topic analytics (real tags only)                   */
  /* ---------------------------------------------------------------- */
  const topics: TopicAnalyticsRow[] = [];
  const bandMap = new Map<string, { attempted: Set<string>; accepted: Set<string> }>();

  if (cf) {
    const topicMap = new Map<
      string,
      {
        attempted: Set<string>;
        accepted: Set<string>;
        acceptedSubs: number;
        failedSubs: number;
        lastActivityAt: string | null;
      }
    >();

    for (const sub of cf.submissions) {
      const band = codeforcesRatingBand(sub.problemRating);
      const bandEntry = bandMap.get(band) ?? { attempted: new Set(), accepted: new Set() };
      bandEntry.attempted.add(sub.problemId);
      if (sub.verdict === 'OK') {
        bandEntry.accepted.add(sub.problemId);
      }
      bandMap.set(band, bandEntry);

      for (const tag of sub.tags) {
        const entry = topicMap.get(tag) ?? {
          attempted: new Set<string>(),
          accepted: new Set<string>(),
          acceptedSubs: 0,
          failedSubs: 0,
          lastActivityAt: null,
        };
        entry.attempted.add(sub.problemId);
        if (sub.verdict === 'OK') {
          entry.accepted.add(sub.problemId);
          entry.acceptedSubs += 1;
        } else if (sub.verdict !== null && sub.verdict !== 'TESTING') {
          entry.failedSubs += 1;
        }
        if (
          sub.submittedAt &&
          Number.isFinite(Date.parse(sub.submittedAt)) &&
          (!entry.lastActivityAt || sub.submittedAt > entry.lastActivityAt)
        ) {
          entry.lastActivityAt = sub.submittedAt;
        }
        topicMap.set(tag, entry);
      }
    }

    for (const [topic, entry] of topicMap.entries()) {
      const decisive = entry.acceptedSubs + entry.failedSubs;
      const acceptanceRate = decisive > 0 ? entry.acceptedSubs / decisive : null;
      topics.push({
        topic,
        attemptedProblems: entry.attempted.size,
        acceptedProblems: entry.accepted.size,
        acceptedSubmissions: entry.acceptedSubs,
        failedSubmissions: entry.failedSubs,
        acceptanceRate,
        lastActivityAt: entry.lastActivityAt,
        classification: classifyTopicEstimate(
          entry.attempted.size,
          entry.accepted.size,
          acceptanceRate,
        ),
      });
    }

    topics.sort((a, b) => {
      if (b.attemptedProblems !== a.attemptedProblems) {
        return b.attemptedProblems - a.attemptedProblems;
      }
      return a.topic < b.topic ? -1 : a.topic > b.topic ? 1 : 0;
    });
  }

  const cfDifficultyBands: DifficultyBandRow[] = BAND_ORDER.filter((label) =>
    bandMap.has(label),
  ).map((label) => {
    const entry = bandMap.get(label)!;
    return {
      label,
      attemptedProblems: entry.attempted.size,
      acceptedProblems: entry.accepted.size,
    };
  });

  /* ---------------------------------------------------------------- */
  /* 2. LeetCode difficulty distribution (no tags fabricated)         */
  /* ---------------------------------------------------------------- */
  const lcDifficulty =
    lc !== null
      ? {
          total: lc.solved.total,
          easy: lc.solved.easy,
          medium: lc.solved.medium,
          hard: lc.solved.hard,
        }
      : null;

  /* ---------------------------------------------------------------- */
  /* 3. Daily & weekly activity (local calendar, DST-safe)            */
  /* ---------------------------------------------------------------- */
  const hasSubmissionData = cf !== null || lc !== null;
  const dailyUnique = new Map<string, Set<string>>();
  const dailyAcceptedSubs = new Map<string, number>();

  if (cf) {
    for (const sub of cf.submissions) {
      if (sub.verdict !== 'OK') continue;
      const ms = Date.parse(sub.submittedAt);
      if (!Number.isFinite(ms)) continue;
      const key = toLocalDateKey(ms);
      const set = dailyUnique.get(key) ?? new Set<string>();
      set.add(`cf:${sub.problemId}`);
      dailyUnique.set(key, set);
      dailyAcceptedSubs.set(key, (dailyAcceptedSubs.get(key) ?? 0) + 1);
    }
  }

  if (lc) {
    for (const sub of lc.recentAccepted) {
      const ms = Date.parse(sub.submittedAt);
      if (!Number.isFinite(ms)) continue;
      const key = toLocalDateKey(ms);
      const set = dailyUnique.get(key) ?? new Set<string>();
      set.add(`lc:${sub.titleSlug}`);
      dailyUnique.set(key, set);
      dailyAcceptedSubs.set(key, (dailyAcceptedSubs.get(key) ?? 0) + 1);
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
      acceptedSubmissions: dailyAcceptedSubs.get(key) ?? 0,
    });
  }

  let weeklyUniqueSolved: number | null = null;
  let activeDaysLast14: number | null = null;
  let currentStreakDays: number | null = null;
  let longestStreakDays: number | null = null;

  if (hasSubmissionData) {
    weeklyUniqueSolved = dailySeries.slice(-7).reduce((sum, p) => sum + p.uniqueSolved, 0);
    activeDaysLast14 = dailySeries.filter((p) => p.uniqueSolved > 0).length;

    // Current streak: consecutive local days ending today (or yesterday if none yet today).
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

    // Longest streak across all active days in the fetched window.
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
  if (cf?.stats.submissionsTruncated) {
    limitations.push('Codeforces analytics reflect only the most recent 1,000 submissions.');
  }
  if (lc) {
    limitations.push('LeetCode public GraphQL does not expose topic tags or failed attempts.');
  }
  if (input.codechef) {
    limitations.push('CodeChef statistics are manually entered (no topic/activity history).');
  }

  return {
    topics,
    cfDifficultyBands,
    lcDifficulty,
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
