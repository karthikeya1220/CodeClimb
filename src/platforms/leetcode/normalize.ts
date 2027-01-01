import type { Difficulty, Problem } from '@/types';
import type { RawLeetCodeDifficultyCount, RawLeetCodeProfileResponse } from './api';
import type { RawCatalogQuestion } from './catalog';
import type {
  LeetCodeContestHistoryEntry,
  LeetCodeContestStats,
  LeetCodeDifficultyCounts,
  LeetCodeRecentSubmission,
  LeetCodeSnapshot,
} from './types';

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ESTIMATED_MINUTES: Record<Difficulty, number> = { easy: 15, medium: 25, hard: 40 };

/** Heuristic solve-time estimate used when the catalog has no duration data. */
export function estimateMinutesForDifficulty(difficulty: Difficulty): number {
  return ESTIMATED_MINUTES[difficulty];
}

function normalizeDifficulty(raw: string | undefined): Difficulty | null {
  switch ((raw ?? '').trim().toLowerCase()) {
    case 'easy':
      return 'easy';
    case 'medium':
      return 'medium';
    case 'hard':
      return 'hard';
    default:
      return null;
  }
}

/**
 * Converts raw LeetCode problem-list rows into app `Problem`s.
 * Invalid rows (bad slug, missing title, unknown difficulty) are dropped.
 */
export function normalizeCatalogQuestions(rows: RawCatalogQuestion[]): Problem[] {
  const problems: Problem[] = [];
  for (const row of rows) {
    if (!row || typeof row.title !== 'string' || !row.title.trim()) continue;
    if (typeof row.titleSlug !== 'string' || !SLUG_PATTERN.test(row.titleSlug)) continue;
    const difficulty = normalizeDifficulty(row.difficulty);
    if (!difficulty) continue;

    const topics = Array.isArray(row.topicTags)
      ? [
          ...new Set(
            row.topicTags
              .map((tag) => (typeof tag?.name === 'string' ? tag.name.trim() : ''))
              .filter((name) => name.length > 0),
          ),
        ]
      : [];

    const rawRate = typeof row.acRate === 'number' && Number.isFinite(row.acRate) ? row.acRate : 0;
    const acceptance = Math.min(100, Math.max(0, Math.round(rawRate)));

    problems.push({
      id: row.titleSlug,
      title: row.title.trim(),
      platform: 'leetcode',
      difficulty,
      topics,
      acceptance,
      estimatedMinutes: ESTIMATED_MINUTES[difficulty],
      // Omitted for free problems so existing Problem comparisons stay stable.
      ...(row.isPaidOnly === true ? { isPaidOnly: true } : {}),
    });
  }
  return problems;
}

export function normalizeLeetCodeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function normalizeDifficultyCounts(
  rows: RawLeetCodeDifficultyCount[] | null | undefined,
): LeetCodeDifficultyCounts {
  const counts: LeetCodeDifficultyCounts = { total: 0, easy: 0, medium: 0, hard: 0 };
  if (!Array.isArray(rows)) {
    return counts;
  }

  for (const row of rows) {
    const value = typeof row?.count === 'number' && Number.isFinite(row.count) ? row.count : 0;
    switch (row?.difficulty) {
      case 'All':
        counts.total = Math.max(0, Math.round(value));
        break;
      case 'Easy':
        counts.easy = Math.max(0, Math.round(value));
        break;
      case 'Medium':
        counts.medium = Math.max(0, Math.round(value));
        break;
      case 'Hard':
        counts.hard = Math.max(0, Math.round(value));
        break;
      default:
        break;
    }
  }

  // Fallback when "All" is omitted but individual buckets are present.
  if (counts.total === 0 && (counts.easy > 0 || counts.medium > 0 || counts.hard > 0)) {
    counts.total = counts.easy + counts.medium + counts.hard;
  }

  return counts;
}

export function normalizeContestStats(
  raw: RawLeetCodeProfileResponse['userContestRanking'],
): LeetCodeContestStats {
  if (!raw || typeof raw !== 'object') {
    return { rating: null, globalRanking: null, attendedContestsCount: null };
  }
  return {
    rating:
      typeof raw.rating === 'number' && Number.isFinite(raw.rating) ? Math.round(raw.rating) : null,
    globalRanking:
      typeof raw.globalRanking === 'number' && Number.isFinite(raw.globalRanking)
        ? Math.round(raw.globalRanking)
        : null,
    attendedContestsCount:
      typeof raw.attendedContestsCount === 'number' && Number.isFinite(raw.attendedContestsCount)
        ? Math.round(raw.attendedContestsCount)
        : null,
  };
}

const MAX_CONTEST_HISTORY = 50;

/**
 * Normalizes attended contest history, oldest contest first. Invalid rows and
 * unattended contest entries are dropped; only the latest 50 are kept.
 */
export function normalizeContestHistory(
  rows: RawLeetCodeProfileResponse['userContestRankingHistory'],
): LeetCodeContestHistoryEntry[] {
  if (!Array.isArray(rows)) return [];

  const entries: LeetCodeContestHistoryEntry[] = [];
  for (const row of rows) {
    if (!row || row.attended !== true) continue;
    const contest = row.contest;
    if (
      !contest ||
      typeof contest.title !== 'string' ||
      !contest.title.trim() ||
      typeof contest.titleSlug !== 'string' ||
      !SLUG_PATTERN.test(contest.titleSlug) ||
      typeof contest.startTime !== 'number' ||
      !Number.isFinite(contest.startTime) ||
      contest.startTime <= 0 ||
      typeof row.rating !== 'number' ||
      !Number.isFinite(row.rating)
    ) {
      continue;
    }
    const intOrNull = (value: number | null | undefined) =>
      typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : null;

    entries.push({
      contestSlug: contest.titleSlug,
      title: contest.title.trim(),
      startAtUtc: new Date(contest.startTime * 1000).toISOString(),
      rating: Math.round(row.rating),
      ranking: intOrNull(row.ranking),
      problemsSolved: intOrNull(row.problemsSolved),
      totalProblems: intOrNull(row.totalProblems),
      finishTimeSeconds: intOrNull(row.finishTimeInSeconds),
    });
  }

  entries.sort((a, b) => Date.parse(a.startAtUtc) - Date.parse(b.startAtUtc));
  return entries.slice(-MAX_CONTEST_HISTORY);
}

export function normalizeRecentAccepted(
  rows: RawLeetCodeProfileResponse['recentAcSubmissionList'],
): LeetCodeRecentSubmission[] {
  if (!Array.isArray(rows)) {
    return [];
  }

  const normalized: LeetCodeRecentSubmission[] = [];
  for (const row of rows) {
    if (
      !row ||
      (typeof row.id !== 'string' && typeof row.id !== 'number') ||
      typeof row.title !== 'string' ||
      !row.title ||
      typeof row.titleSlug !== 'string' ||
      !row.titleSlug
    ) {
      continue;
    }
    const epochSeconds =
      typeof row.timestamp === 'number'
        ? row.timestamp
        : typeof row.timestamp === 'string'
          ? Number(row.timestamp)
          : Number.NaN;
    if (!Number.isFinite(epochSeconds) || epochSeconds <= 0) {
      continue;
    }
    normalized.push({
      id: String(row.id),
      title: row.title,
      titleSlug: row.titleSlug,
      submittedAt: new Date(epochSeconds * 1000).toISOString(),
    });
  }

  return normalized;
}

export function buildLeetCodeSnapshot(params: {
  usernameKey: string;
  raw: RawLeetCodeProfileResponse;
  nowIso?: string;
}): LeetCodeSnapshot {
  const nowIso = params.nowIso ?? new Date().toISOString();
  const matched = params.raw.matchedUser;
  const canonicalUsername = matched?.username ?? params.usernameKey;
  const profileRanking =
    typeof matched?.profile?.ranking === 'number' && Number.isFinite(matched.profile.ranking)
      ? Math.round(matched.profile.ranking)
      : null;

  return {
    usernameKey: params.usernameKey,
    username: canonicalUsername,
    profileRanking,
    solved: normalizeDifficultyCounts(matched?.submitStatsGlobal?.acSubmissionNum),
    contest: normalizeContestStats(params.raw.userContestRanking),
    contestHistory: normalizeContestHistory(params.raw.userContestRankingHistory),
    recentAccepted: normalizeRecentAccepted(params.raw.recentAcSubmissionList),
    profileFetchedAt: nowIso,
    lastSyncedAt: nowIso,
  };
}
