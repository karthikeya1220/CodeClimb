import type { CodeChefSnapshot } from '@/platforms/codechef/types';
import type { ContestItem } from '@/platforms/contests/types';
import { classifyContestPhase } from '@/platforms/contests/normalize';
import type { LeetCodeSnapshot } from '@/platforms/leetcode/types';
import { buildCodeforcesProblemUrl, buildLeetCodeProblemUrl } from '@/platforms/summary';
import type { CodeforcesSnapshot } from '@/platforms/types';
import type { PlatformId } from '@/types';

export type RecommendationCategory =
  'weak_area' | 'revision' | 'difficulty_progression' | 'consistency' | 'contest_prep';

/**
 * Clearly separates problem/submission-grounded items from higher-level
 * topic/goal guidance so users never mistake guidance for fabricated data.
 */
export type RecommendationConfidence = 'evidence' | 'guidance';

export interface PracticeRecommendation {
  /** Stable deterministic identifier for deduplication and dismissal. */
  id: string;
  category: RecommendationCategory;
  confidence: RecommendationConfidence;
  platform: PlatformId | null;
  title: string;
  explanation: string;
  /** Higher score ranks first. */
  score: number;
  problemUrl: string | null;
  tags: string[];
  difficultyLabel: string | null;
}

export interface DailyPracticeResult {
  recommendations: PracticeRecommendation[];
  /**
   * Count of unique accepted submissions on today's local date across synced
   * Codeforces/LeetCode feeds, or `null` when neither feed is synced.
   */
  solvedTodayCount: number | null;
  dailyGoal: number;
  hasEnoughData: boolean;
  dataNote: string;
}

export interface BuildRecommendationsInput {
  codeforces: CodeforcesSnapshot | null;
  leetcode: LeetCodeSnapshot | null;
  codechef: CodeChefSnapshot | null;
  upcomingContests: ContestItem[];
  dailyGoal: number;
  dismissedIds?: readonly string[];
  nowMs?: number;
}

const CATEGORY_ORDER: Record<RecommendationCategory, number> = {
  weak_area: 1,
  contest_prep: 2,
  revision: 3,
  difficulty_progression: 4,
  consistency: 5,
};

const DAY_MS = 86_400_000;

function localDateKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/**
 * Transparent deterministic scoring rules (0–100):
 * - Repeated failed problem (≥2 fails, unsolved in fetched window): 95
 * - Weak topic tag (≥2 fails and ≥50% failure rate in fetched window): 82
 * - Upcoming contest prep (within 72h): 76
 * - Revision of previously solved problem (≥7 days old): 65
 * - Difficulty progression guidance (grounded in rating/ratio): 55
 * - Consistency nudge (≥3 days since latest synced AC): 50
 *
 * Tie-breaking: score DESC → category order ASC → id ASC.
 */
export function buildDailyRecommendations(input: BuildRecommendationsInput): DailyPracticeResult {
  const nowMs = input.nowMs ?? Date.now();
  const dismissed = new Set(input.dismissedIds ?? []);
  const safeDailyGoal =
    Number.isFinite(input.dailyGoal) && input.dailyGoal >= 1 ? Math.round(input.dailyGoal) : 3;

  const candidates: PracticeRecommendation[] = [];
  const seenIds = new Set<string>();
  const add = (rec: PracticeRecommendation) => {
    if (seenIds.has(rec.id) || dismissed.has(rec.id)) return;
    seenIds.add(rec.id);
    candidates.push(rec);
  };

  const todayKey = localDateKey(nowMs);
  const hasAnySubmissionFeed = input.codeforces !== null || input.leetcode !== null;
  let solvedTodayCount: number | null = hasAnySubmissionFeed ? 0 : null;
  let latestAcMs: number | null = null;

  /* ---------------------------------------------------------------- */
  /* 1. Codeforces signals (submissions, tags, rating, revisions)     */
  /* ---------------------------------------------------------------- */
  const cf = input.codeforces;
  if (cf) {
    const solvedProblemIds = new Set(cf.solvedProblems.map((p) => p.problemId));
    const failCountByProblem = new Map<string, number>();
    const tagStats = new Map<string, { accepted: number; failed: number }>();

    for (const sub of cf.submissions) {
      if (sub.verdict === 'OK') {
        const subMs = Date.parse(sub.submittedAt);
        if (Number.isFinite(subMs)) {
          if (latestAcMs === null || subMs > latestAcMs) latestAcMs = subMs;
        }
        for (const tag of sub.tags) {
          const stat = tagStats.get(tag) ?? { accepted: 0, failed: 0 };
          stat.accepted += 1;
          tagStats.set(tag, stat);
        }
      } else if (sub.verdict !== null && sub.verdict !== 'TESTING') {
        failCountByProblem.set(sub.problemId, (failCountByProblem.get(sub.problemId) ?? 0) + 1);
        for (const tag of sub.tags) {
          const stat = tagStats.get(tag) ?? { accepted: 0, failed: 0 };
          stat.failed += 1;
          tagStats.set(tag, stat);
        }
      }
    }

    if (solvedTodayCount !== null) {
      const todayCf = new Set<string>();
      for (const sub of cf.solvedProblems) {
        const subMs = Date.parse(sub.submittedAt);
        if (Number.isFinite(subMs) && localDateKey(subMs) === todayKey) {
          todayCf.add(sub.problemId);
        }
      }
      solvedTodayCount += todayCf.size;
    }

    // 1a. Repeated unsuccessful attempts (≥2 fails, not accepted in fetched window).
    const retryProblems = new Map<string, (typeof cf.submissions)[number]>();
    for (const sub of cf.submissions) {
      if (solvedProblemIds.has(sub.problemId)) continue;
      if ((failCountByProblem.get(sub.problemId) ?? 0) < 2) continue;
      if (!retryProblems.has(sub.problemId)) {
        retryProblems.set(sub.problemId, sub);
      }
    }
    const sortedRetries = [...retryProblems.values()]
      .sort((a, b) => {
        const fa = failCountByProblem.get(a.problemId) ?? 0;
        const fb = failCountByProblem.get(b.problemId) ?? 0;
        if (fb !== fa) return fb - fa;
        return a.problemId < b.problemId ? -1 : a.problemId > b.problemId ? 1 : 0;
      })
      .slice(0, 2);

    for (const sub of sortedRetries) {
      const fails = failCountByProblem.get(sub.problemId) ?? 0;
      add({
        id: `cf-retry-${sub.problemId}`,
        category: 'weak_area',
        confidence: 'evidence',
        platform: 'codeforces',
        title: `${sub.contestId ? `${sub.contestId}${sub.problemIndex}. ` : `${sub.problemIndex}. `}${sub.problemName}`,
        explanation: `${fails} unsuccessful attempts in your fetched Codeforces submissions. Re-read constraints and try a clean solution.`,
        score: 95,
        problemUrl: buildCodeforcesProblemUrl(sub.contestId, sub.problemIndex),
        tags: sub.tags.slice(0, 4),
        difficultyLabel: sub.problemRating !== null ? `CF ${sub.problemRating}` : null,
      });
    }

    // 1b. Weak topic tag (requires ≥2 failures AND ≥50% fail rate — never from 1 failure).
    const weakTags = [...tagStats.entries()]
      .filter(([, s]) => s.failed >= 2 && s.failed / (s.accepted + s.failed) >= 0.5)
      .sort((a, b) => {
        const rateA = a[1].failed / (a[1].accepted + a[1].failed);
        const rateB = b[1].failed / (b[1].accepted + b[1].failed);
        if (rateB !== rateA) return rateB - rateA;
        if (b[1].failed !== a[1].failed) return b[1].failed - a[1].failed;
        return a[0] < b[0] ? -1 : 1;
      });

    if (weakTags.length > 0) {
      const [tag, stat] = weakTags[0];
      const total = stat.accepted + stat.failed;
      add({
        id: `cf-tag-${tag.toLowerCase().replace(/\s+/g, '-')}`,
        category: 'weak_area',
        confidence: 'guidance',
        platform: 'codeforces',
        title: `Focus topic: ${tag}`,
        explanation: `${stat.failed} of ${total} fetched Codeforces submissions tagged "${tag}" did not pass. Practice 1–2 fundamentals in this topic.`,
        score: 82,
        problemUrl: null,
        tags: [tag],
        difficultyLabel: null,
      });
    }

    // 1c. Revision: solved problem ≥7 days old (oldest recent candidate first).
    const revisionCandidate = cf.solvedProblems.find((sub) => {
      const subMs = Date.parse(sub.submittedAt);
      return Number.isFinite(subMs) && nowMs - subMs >= 7 * DAY_MS;
    });
    if (revisionCandidate) {
      const daysAgo = Math.floor((nowMs - Date.parse(revisionCandidate.submittedAt)) / DAY_MS);
      add({
        id: `cf-rev-${revisionCandidate.problemId}`,
        category: 'revision',
        confidence: 'evidence',
        platform: 'codeforces',
        title: `${revisionCandidate.contestId ? `${revisionCandidate.contestId}${revisionCandidate.problemIndex}. ` : `${revisionCandidate.problemIndex}. `}${revisionCandidate.problemName}`,
        explanation: `Solved ${daysAgo} days ago on Codeforces. Revisit it from memory to lock in the pattern.`,
        score: 65,
        problemUrl: buildCodeforcesProblemUrl(
          revisionCandidate.contestId,
          revisionCandidate.problemIndex,
        ),
        tags: revisionCandidate.tags.slice(0, 4),
        difficultyLabel:
          revisionCandidate.problemRating !== null ? `CF ${revisionCandidate.problemRating}` : null,
      });
    }

    // 1d. Codeforces difficulty progression (strictly CF rating scale).
    if (cf.stats.currentRating !== null) {
      const targetMin = Math.max(800, Math.round((cf.stats.currentRating + 100) / 100) * 100);
      const targetMax = targetMin + 200;
      add({
        id: `cf-prog-${targetMin}`,
        category: 'difficulty_progression',
        confidence: 'guidance',
        platform: 'codeforces',
        title: `Stretch to Codeforces ${targetMin}–${targetMax}`,
        explanation: `Based on your current Codeforces rating (${cf.stats.currentRating}), solving problems just above your comfort zone builds contest speed.`,
        score: 55,
        problemUrl: null,
        tags: [],
        difficultyLabel: `CF ${targetMin}–${targetMax}`,
      });
    }
  }

  /* ---------------------------------------------------------------- */
  /* 2. LeetCode signals (solved breakdown, recent accepted)          */
  /* ---------------------------------------------------------------- */
  const lc = input.leetcode;
  if (lc) {
    if (solvedTodayCount !== null) {
      const todayLc = new Set<string>();
      for (const sub of lc.recentAccepted) {
        const subMs = Date.parse(sub.submittedAt);
        if (Number.isFinite(subMs)) {
          if (latestAcMs === null || subMs > latestAcMs) latestAcMs = subMs;
          if (localDateKey(subMs) === todayKey) {
            todayLc.add(sub.titleSlug);
          }
        }
      }
      solvedTodayCount += todayLc.size;
    }

    // 2a. Difficulty progression on LeetCode's own scale.
    if (lc.solved.total > 0) {
      const easyRatio = lc.solved.easy / lc.solved.total;
      const hardRatio = lc.solved.hard / lc.solved.total;
      if (easyRatio >= 0.6 && lc.solved.medium < lc.solved.easy) {
        add({
          id: 'lc-prog-medium',
          category: 'difficulty_progression',
          confidence: 'guidance',
          platform: 'leetcode',
          title: 'Step up to LeetCode Medium problems',
          explanation: `${lc.solved.easy} of your ${lc.solved.total} solved LeetCode problems are Easy. Mix in Medium problems today to broaden pattern depth.`,
          score: 56,
          problemUrl: null,
          tags: [],
          difficultyLabel: 'Medium',
        });
      } else if (lc.solved.medium >= 20 && hardRatio < 0.15) {
        add({
          id: 'lc-prog-hard',
          category: 'difficulty_progression',
          confidence: 'guidance',
          platform: 'leetcode',
          title: 'Try a LeetCode Hard problem',
          explanation: `You have solved ${lc.solved.medium} Medium problems (${lc.solved.hard} Hard). One guided Hard attempt strengthens problem decomposition.`,
          score: 54,
          problemUrl: null,
          tags: [],
          difficultyLabel: 'Hard',
        });
      }
    }

    // 2b. Revision of an older recent accepted LeetCode problem (≥7 days old).
    const lcRev = lc.recentAccepted.find((sub) => {
      const subMs = Date.parse(sub.submittedAt);
      return Number.isFinite(subMs) && nowMs - subMs >= 7 * DAY_MS;
    });
    if (lcRev) {
      const daysAgo = Math.floor((nowMs - Date.parse(lcRev.submittedAt)) / DAY_MS);
      add({
        id: `lc-rev-${lcRev.titleSlug}`,
        category: 'revision',
        confidence: 'evidence',
        platform: 'leetcode',
        title: lcRev.title,
        explanation: `Accepted ${daysAgo} days ago on LeetCode. Re-solving it cleanly tests retention without peeking at notes.`,
        score: 64,
        problemUrl: buildLeetCodeProblemUrl(lcRev.titleSlug),
        tags: [],
        difficultyLabel: null,
      });
    }
  }

  /* ---------------------------------------------------------------- */
  /* 3. Contest prep (upcoming within 72 hours)                       */
  /* ---------------------------------------------------------------- */
  const nextContest = [...input.upcomingContests]
    .filter((c) => {
      const phase = classifyContestPhase(c.startAtUtc, c.endAtUtc, nowMs);
      const startMs = Date.parse(c.startAtUtc);
      return phase === 'upcoming' && startMs - nowMs <= 72 * 3_600_000;
    })
    .sort((a, b) => Date.parse(a.startAtUtc) - Date.parse(b.startAtUtc))[0];

  if (nextContest) {
    const hoursAway = Math.max(
      1,
      Math.round((Date.parse(nextContest.startAtUtc) - nowMs) / 3_600_000),
    );
    add({
      id: `prep-${nextContest.platform}-${nextContest.id}`,
      category: 'contest_prep',
      confidence: 'guidance',
      platform: nextContest.platform,
      title: `Warm up for ${nextContest.name}`,
      explanation: `Starts in ~${hoursAway}h. Do a timed warm-up set on ${nextContest.platform} before the round begins.`,
      score: 76,
      problemUrl: nextContest.url,
      tags: [],
      difficultyLabel: null,
    });
  }

  /* ---------------------------------------------------------------- */
  /* 4. Consistency nudge (≥3 days gap in synced submissions)         */
  /* ---------------------------------------------------------------- */
  if (latestAcMs !== null && nowMs - latestAcMs >= 3 * DAY_MS) {
    const gapDays = Math.floor((nowMs - latestAcMs) / DAY_MS);
    add({
      id: 'consistency-gap',
      category: 'consistency',
      confidence: 'guidance',
      platform: null,
      title: 'Rebuild your daily rhythm',
      explanation: `Your latest synced accepted submission was ${gapDays} days ago. Aim for ${safeDailyGoal} problem${safeDailyGoal === 1 ? '' : 's'} today — start with a quick warm-up.`,
      score: 50,
      problemUrl: null,
      tags: [],
      difficultyLabel: null,
    });
  }

  candidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const catDiff = CATEGORY_ORDER[a.category] - CATEGORY_ORDER[b.category];
    if (catDiff !== 0) return catDiff;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  const maxItems = Math.max(safeDailyGoal, 3);
  const limited = candidates.slice(0, Math.min(maxItems, 6));
  const hasEnoughData = hasAnySubmissionFeed || input.codechef !== null || Boolean(nextContest);

  const dataNote = !hasAnySubmissionFeed
    ? 'Sync Codeforces or LeetCode to unlock personalized, evidence-backed recommendations. CodeChef manual stats do not include submission history.'
    : cf?.stats.submissionsTruncated
      ? 'Based on your latest 1,000 Codeforces submissions and recent LeetCode accepted items (no AI).'
      : 'Derived deterministically from your synced Codeforces and LeetCode data (no AI).';

  return {
    recommendations: limited,
    solvedTodayCount,
    dailyGoal: safeDailyGoal,
    hasEnoughData,
    dataNote,
  };
}
