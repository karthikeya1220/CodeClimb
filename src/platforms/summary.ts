import type { CodeChefSnapshot } from '@/platforms/codechef/types';
import type { LeetCodeSnapshot } from '@/platforms/leetcode/types';
import type { CodeforcesSnapshot } from '@/platforms/types';
import type { PlatformAccount, PlatformId } from '@/types';

export type PlatformFreshness = 'not_linked' | 'empty' | 'fresh' | 'cached' | 'error' | 'manual';

export type PlatformDataSource = 'official_api' | 'unofficial_graphql' | 'manual' | 'none';

export interface UnifiedPlatformRow {
  platform: PlatformId;
  linked: boolean;
  handle: string | null;
  source: PlatformDataSource;
  freshness: PlatformFreshness;
  /** Strictly per-platform — NEVER summed across judges as globally unique. */
  solved: number | null;
  solvedNote: string | null;
  /** Strictly per-platform — NEVER averaged across incompatible rating systems. */
  rating: number | null;
  rankLabel: string | null;
  contests: number | null;
  lastUpdatedAt: string | null;
  error: string | null;
}

export interface UnifiedActivityItem {
  id: string;
  platform: 'codeforces' | 'leetcode';
  title: string;
  submittedAt: string;
  /** Constructed strictly from validated platform identifiers, or null. */
  url: string | null;
  meta: string | null;
}

export interface UnifiedDashboardSummary {
  linkedCount: number;
  totalPlatforms: 3;
  platforms: UnifiedPlatformRow[];
  recentActivity: UnifiedActivityItem[];
  hasAnyStats: boolean;
}

export interface PlatformSliceInput<TSnapshot> {
  snapshot: TSnapshot | null;
  fromCache?: boolean;
  error: string | null;
}

export interface BuildUnifiedDashboardInput {
  accounts: PlatformAccount[];
  codeforces: PlatformSliceInput<CodeforcesSnapshot>;
  leetcode: PlatformSliceInput<LeetCodeSnapshot>;
  codechef: PlatformSliceInput<CodeChefSnapshot>;
  activityLimit?: number;
}

/**
 * Safely constructs a Codeforces problem URL from numeric contestId + index.
 * Rejects non-positive contest IDs or suspicious indices.
 */
export function buildCodeforcesProblemUrl(
  contestId: number | null,
  problemIndex: string,
): string | null {
  if (typeof contestId !== 'number' || !Number.isInteger(contestId) || contestId <= 0) {
    return null;
  }
  if (!/^[A-Za-z0-9]{1,8}$/.test(problemIndex)) {
    return null;
  }
  return `https://codeforces.com/problemset/problem/${contestId}/${problemIndex}`;
}

/**
 * Safely constructs a LeetCode problem URL from a validated titleSlug.
 */
export function buildLeetCodeProblemUrl(titleSlug: string): string | null {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(titleSlug)) {
    return null;
  }
  return `https://leetcode.com/problems/${titleSlug}/`;
}

function resolveRemoteFreshness(
  linked: boolean,
  hasSnapshot: boolean,
  fromCache: boolean,
  error: string | null,
): PlatformFreshness {
  if (!linked) return 'not_linked';
  if (error) return 'error';
  if (!hasSnapshot) return 'empty';
  return fromCache ? 'cached' : 'fresh';
}

/**
 * Pure, deterministic derivation of the unified Home dashboard from existing
 * platform stores.
 *
 * Correctness guarantees:
 * - Never sums solved counts across platforms as globally unique problems.
 * - Never averages or converts ratings across platforms.
 * - Never converts missing (`null`) data into `0`.
 * - Clearly separates `official_api`, `unofficial_graphql`, and `manual`.
 * - Never fabricates CodeChef activity.
 */
export function buildUnifiedDashboard(input: BuildUnifiedDashboardInput): UnifiedDashboardSummary {
  const cfAccount = input.accounts.find((account) => account.platform === 'codeforces') ?? null;
  const lcAccount = input.accounts.find((account) => account.platform === 'leetcode') ?? null;
  const ccAccount = input.accounts.find((account) => account.platform === 'codechef') ?? null;

  const cfSnap =
    cfAccount && input.codeforces.snapshot?.handleKey === cfAccount.username.trim().toLowerCase()
      ? input.codeforces.snapshot
      : null;
  const lcSnap =
    lcAccount && input.leetcode.snapshot?.usernameKey === lcAccount.username.trim().toLowerCase()
      ? input.leetcode.snapshot
      : null;
  const ccSnap =
    ccAccount && input.codechef.snapshot?.usernameKey === ccAccount.username.trim().toLowerCase()
      ? input.codechef.snapshot
      : null;

  const platforms: UnifiedPlatformRow[] = [
    {
      platform: 'codeforces',
      linked: cfAccount !== null,
      handle: cfSnap?.profile.handle ?? cfAccount?.username ?? null,
      source: cfAccount ? 'official_api' : 'none',
      freshness: resolveRemoteFreshness(
        cfAccount !== null,
        cfSnap !== null,
        Boolean(input.codeforces.fromCache),
        input.codeforces.error,
      ),
      solved: cfSnap ? cfSnap.stats.uniqueSolvedCount : null,
      solvedNote: cfSnap
        ? cfSnap.stats.submissionsTruncated
          ? `latest ${cfSnap.stats.totalSubmissions} subs`
          : 'deduplicated'
        : null,
      rating: cfSnap ? cfSnap.stats.currentRating : null,
      rankLabel: cfSnap?.stats.currentRank ?? null,
      contests: cfSnap ? cfSnap.stats.ratedContests : null,
      lastUpdatedAt: cfSnap?.lastSyncedAt ?? null,
      error: input.codeforces.error,
    },
    {
      platform: 'leetcode',
      linked: lcAccount !== null,
      handle: lcSnap?.username ?? lcAccount?.username ?? null,
      source: lcAccount ? 'unofficial_graphql' : 'none',
      freshness: resolveRemoteFreshness(
        lcAccount !== null,
        lcSnap !== null,
        Boolean(input.leetcode.fromCache),
        input.leetcode.error,
      ),
      solved: lcSnap ? lcSnap.solved.total : null,
      solvedNote: lcSnap
        ? `E ${lcSnap.solved.easy} · M ${lcSnap.solved.medium} · H ${lcSnap.solved.hard}`
        : null,
      rating: lcSnap ? lcSnap.contest.rating : null,
      rankLabel:
        lcSnap && lcSnap.profileRanking !== null
          ? `#${lcSnap.profileRanking.toLocaleString()}`
          : null,
      contests: lcSnap ? lcSnap.contest.attendedContestsCount : null,
      lastUpdatedAt: lcSnap?.profileFetchedAt ?? null,
      error: input.leetcode.error,
    },
    {
      platform: 'codechef',
      linked: ccAccount !== null,
      handle: ccSnap?.username ?? ccAccount?.username ?? null,
      source: ccAccount ? 'manual' : 'none',
      freshness: !ccAccount
        ? 'not_linked'
        : input.codechef.error
          ? 'error'
          : ccSnap
            ? 'manual'
            : 'empty',
      solved: ccSnap ? ccSnap.totalSolved : null,
      solvedNote: ccSnap && ccSnap.totalSolved !== null ? 'manual entry' : null,
      rating: ccSnap ? ccSnap.rating : null,
      rankLabel: ccSnap && ccSnap.stars !== null ? `${ccSnap.stars}★` : null,
      contests: null,
      lastUpdatedAt: ccSnap?.lastUpdatedAt ?? null,
      error: input.codechef.error,
    },
  ];

  const recentActivity: UnifiedActivityItem[] = [];

  if (cfSnap) {
    for (const sub of cfSnap.solvedProblems) {
      recentActivity.push({
        id: `cf-${sub.problemId}`,
        platform: 'codeforces',
        title: `${sub.contestId ? `${sub.contestId}${sub.problemIndex}. ` : `${sub.problemIndex}. `}${sub.problemName}`,
        submittedAt: sub.submittedAt,
        url: buildCodeforcesProblemUrl(sub.contestId, sub.problemIndex),
        meta:
          sub.problemRating !== null
            ? `★ ${sub.problemRating} · ${sub.programmingLanguage}`
            : sub.programmingLanguage,
      });
    }
  }

  if (lcSnap) {
    for (const sub of lcSnap.recentAccepted) {
      recentActivity.push({
        id: `lc-${sub.id}`,
        platform: 'leetcode',
        title: sub.title,
        submittedAt: sub.submittedAt,
        url: buildLeetCodeProblemUrl(sub.titleSlug),
        meta: 'Accepted',
      });
    }
  }

  recentActivity.sort((a, b) =>
    a.submittedAt < b.submittedAt ? 1 : a.submittedAt > b.submittedAt ? -1 : 0,
  );

  const limit = input.activityLimit ?? 8;
  const linkedCount = platforms.filter((row) => row.linked).length;
  const hasAnyStats = cfSnap !== null || lcSnap !== null || ccSnap !== null;

  return {
    linkedCount,
    totalPlatforms: 3,
    platforms,
    recentActivity: recentActivity.slice(0, limit),
    hasAnyStats,
  };
}
