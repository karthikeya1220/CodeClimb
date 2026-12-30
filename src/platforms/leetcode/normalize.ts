import type { RawLeetCodeDifficultyCount, RawLeetCodeProfileResponse } from './api';
import type {
  LeetCodeContestStats,
  LeetCodeDifficultyCounts,
  LeetCodeRecentSubmission,
  LeetCodeSnapshot,
} from './types';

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
    recentAccepted: normalizeRecentAccepted(params.raw.recentAcSubmissionList),
    profileFetchedAt: nowIso,
    lastSyncedAt: nowIso,
  };
}
