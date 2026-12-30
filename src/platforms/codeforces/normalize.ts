import type {
  CodeforcesProfile,
  CodeforcesSnapshot,
  CodeforcesStats,
  NormalizedRatingEntry,
  NormalizedSubmission,
} from '@/platforms/types';
import type {
  RawCodeforcesProblem,
  RawCodeforcesRatingChange,
  RawCodeforcesSubmission,
  RawCodeforcesUser,
} from './api';

/**
 * Builds a stable identifier for a Codeforces problem so accepted submissions
 * are deduplicated reliably across contest and problemset/gym entries.
 */
export function stableProblemId(problem: RawCodeforcesProblem, fallbackContestId?: number): string {
  const prefix = problem.contestId ?? fallbackContestId ?? problem.problemsetName ?? 'unknown';
  return `${prefix}-${problem.index}`;
}

export function normalizeProfile(raw: RawCodeforcesUser): CodeforcesProfile {
  return {
    handle: raw.handle,
    rating: typeof raw.rating === 'number' ? raw.rating : null,
    maxRating: typeof raw.maxRating === 'number' ? raw.maxRating : null,
    rank: typeof raw.rank === 'string' && raw.rank.length > 0 ? raw.rank : null,
    maxRank: typeof raw.maxRank === 'string' && raw.maxRank.length > 0 ? raw.maxRank : null,
    contribution: typeof raw.contribution === 'number' ? raw.contribution : 0,
    titlePhoto: typeof raw.titlePhoto === 'string' ? raw.titlePhoto : null,
  };
}

export function normalizeRatingHistory(rows: RawCodeforcesRatingChange[]): NormalizedRatingEntry[] {
  return rows
    .filter(
      (row) =>
        typeof row.contestId === 'number' &&
        typeof row.newRating === 'number' &&
        typeof row.ratingUpdateTimeSeconds === 'number',
    )
    .map((row) => ({
      contestId: row.contestId,
      contestName: row.contestName,
      rank: row.rank,
      oldRating: row.oldRating,
      newRating: row.newRating,
      updatedAt: new Date(row.ratingUpdateTimeSeconds * 1000).toISOString(),
    }))
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0));
}

export function normalizeSubmissions(rows: RawCodeforcesSubmission[]): NormalizedSubmission[] {
  return rows
    .filter(
      (row) =>
        typeof row.id === 'number' &&
        typeof row.creationTimeSeconds === 'number' &&
        row.problem &&
        typeof row.problem.index === 'string' &&
        typeof row.problem.name === 'string',
    )
    .map((row) => {
      const contestId =
        typeof row.problem.contestId === 'number'
          ? row.problem.contestId
          : typeof row.contestId === 'number'
            ? row.contestId
            : null;
      return {
        submissionId: row.id,
        problemId: stableProblemId(row.problem, row.contestId),
        contestId,
        problemIndex: row.problem.index,
        problemName: row.problem.name,
        problemRating: typeof row.problem.rating === 'number' ? row.problem.rating : null,
        tags: Array.isArray(row.problem.tags) ? row.problem.tags : [],
        submittedAt: new Date(row.creationTimeSeconds * 1000).toISOString(),
        verdict: typeof row.verdict === 'string' ? row.verdict : null,
        programmingLanguage:
          typeof row.programmingLanguage === 'string' ? row.programmingLanguage : 'Unknown',
      };
    })
    .sort((a, b) => (a.submittedAt < b.submittedAt ? 1 : a.submittedAt > b.submittedAt ? -1 : 0));
}

/**
 * Deduplicates accepted submissions (`verdict === 'OK'`) by `problemId`,
 * keeping the most recent accepted submission per unique problem.
 */
export function deduplicateSolvedProblems(
  submissions: NormalizedSubmission[],
): NormalizedSubmission[] {
  const seen = new Set<string>();
  const unique: NormalizedSubmission[] = [];
  for (const sub of submissions) {
    if (sub.verdict !== 'OK') {
      continue;
    }
    if (seen.has(sub.problemId)) {
      continue;
    }
    seen.add(sub.problemId);
    unique.push(sub);
  }
  return unique;
}

export function computeStats(
  profile: CodeforcesProfile,
  ratingHistory: NormalizedRatingEntry[],
  submissions: NormalizedSubmission[],
  solvedProblems: NormalizedSubmission[],
  submissionsTruncated: boolean,
): CodeforcesStats {
  let acceptedSubmissions = 0;
  let failedAttempts = 0;
  for (const sub of submissions) {
    if (sub.verdict === 'OK') {
      acceptedSubmissions += 1;
    } else if (sub.verdict !== null && sub.verdict !== 'TESTING') {
      failedAttempts += 1;
    }
  }

  return {
    currentRating: profile.rating,
    maxRating: profile.maxRating,
    currentRank: profile.rank,
    maxRank: profile.maxRank,
    ratedContests: ratingHistory.length,
    totalSubmissions: submissions.length,
    acceptedSubmissions,
    failedAttempts,
    uniqueSolvedCount: solvedProblems.length,
    submissionsTruncated,
  };
}

export function buildCodeforcesSnapshot(params: {
  handleKey: string;
  rawUser: RawCodeforcesUser;
  rawRatings: RawCodeforcesRatingChange[];
  rawSubmissions: RawCodeforcesSubmission[];
  fetchedCountLimit: number;
  nowIso?: string;
}): CodeforcesSnapshot {
  const nowIso = params.nowIso ?? new Date().toISOString();
  const profile = normalizeProfile(params.rawUser);
  const ratingHistory = normalizeRatingHistory(params.rawRatings);
  const submissions = normalizeSubmissions(params.rawSubmissions);
  const solvedProblems = deduplicateSolvedProblems(submissions);
  const submissionsTruncated = params.rawSubmissions.length >= params.fetchedCountLimit;
  const stats = computeStats(
    profile,
    ratingHistory,
    submissions,
    solvedProblems,
    submissionsTruncated,
  );

  return {
    handleKey: params.handleKey,
    profile,
    ratingHistory,
    submissions,
    solvedProblems,
    stats,
    profileFetchedAt: nowIso,
    lastSyncedAt: nowIso,
  };
}
