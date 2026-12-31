import type { LeetCodeSnapshot } from '@/platforms/leetcode/types';
import type { PlatformAccount } from '@/types';

export type DataFreshness = 'not_linked' | 'empty' | 'fresh' | 'cached' | 'error';

export interface LeetCodeActivityItem {
  id: string;
  title: string;
  submittedAt: string;
  url: string | null;
}

export interface LeetCodeHomeSummary {
  linked: boolean;
  username: string | null;
  freshness: DataFreshness;
  solvedTotal: number | null;
  solvedEasy: number | null;
  solvedMedium: number | null;
  solvedHard: number | null;
  contestRating: number | null;
  contestGlobalRanking: number | null;
  attendedContestsCount: number | null;
  profileRanking: number | null;
  lastUpdatedAt: string | null;
  error: string | null;
  recentActivity: LeetCodeActivityItem[];
}

export interface BuildHomeSummaryInput {
  accounts: PlatformAccount[];
  leetcode: {
    snapshot: LeetCodeSnapshot | null;
    fromCache?: boolean;
    error: string | null;
  };
  activityLimit?: number;
}

/** Safely constructs a LeetCode problem URL from a validated titleSlug. */
export function buildLeetCodeProblemUrl(titleSlug: string): string | null {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(titleSlug)) {
    return null;
  }
  return `https://leetcode.com/problems/${titleSlug}/`;
}

/**
 * Pure, deterministic derivation of the LeetCode Home summary.
 * Missing values stay `null` (never coerced to `0`), and error status takes
 * precedence over fresh/cached labels.
 */
export function buildLeetCodeHomeSummary(input: BuildHomeSummaryInput): LeetCodeHomeSummary {
  const account = input.accounts.find((a) => a.platform === 'leetcode') ?? null;
  const linked = account !== null;
  const snap =
    account && input.leetcode.snapshot?.usernameKey === account.username.trim().toLowerCase()
      ? input.leetcode.snapshot
      : null;

  const freshness: DataFreshness = !linked
    ? 'not_linked'
    : input.leetcode.error
      ? 'error'
      : !snap
        ? 'empty'
        : input.leetcode.fromCache
          ? 'cached'
          : 'fresh';

  const limit = input.activityLimit ?? 8;
  const recentActivity: LeetCodeActivityItem[] = snap
    ? [...snap.recentAccepted]
        .sort((a, b) =>
          a.submittedAt < b.submittedAt ? 1 : a.submittedAt > b.submittedAt ? -1 : 0,
        )
        .slice(0, limit)
        .map((sub) => ({
          id: sub.id,
          title: sub.title,
          submittedAt: sub.submittedAt,
          url: buildLeetCodeProblemUrl(sub.titleSlug),
        }))
    : [];

  return {
    linked,
    username: snap?.username ?? account?.username ?? null,
    freshness,
    solvedTotal: snap ? snap.solved.total : null,
    solvedEasy: snap ? snap.solved.easy : null,
    solvedMedium: snap ? snap.solved.medium : null,
    solvedHard: snap ? snap.solved.hard : null,
    contestRating: snap ? snap.contest.rating : null,
    contestGlobalRanking: snap ? snap.contest.globalRanking : null,
    attendedContestsCount: snap ? snap.contest.attendedContestsCount : null,
    profileRanking: snap ? snap.profileRanking : null,
    lastUpdatedAt: snap?.profileFetchedAt ?? null,
    error: input.leetcode.error,
    recentActivity,
  };
}
