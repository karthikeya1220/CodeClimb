import { classifyContestPhase } from '@/platforms/contests/normalize';
import type { ContestItem } from '@/platforms/contests/types';
import type { LeetCodeSnapshot } from '@/platforms/leetcode/types';
import { buildLeetCodeProblemUrl } from '@/platforms/summary';

export type RecommendationCategory =
  'revision' | 'difficulty_progression' | 'consistency' | 'contest_prep';

/**
 * Separates submission-grounded items (`evidence`) from higher-level
 * difficulty/goal guidance (`guidance`).
 */
export type RecommendationConfidence = 'evidence' | 'guidance';

export interface PracticeRecommendation {
  id: string;
  category: RecommendationCategory;
  confidence: RecommendationConfidence;
  title: string;
  explanation: string;
  score: number;
  problemUrl: string | null;
  difficultyLabel: string | null;
}

export interface DailyPracticeResult {
  recommendations: PracticeRecommendation[];
  /**
   * Count of unique accepted submissions on today's local date from LeetCode's
   * recent accepted feed, or `null` when LeetCode has not been synced.
   */
  solvedTodayCount: number | null;
  dailyGoal: number;
  hasEnoughData: boolean;
  dataNote: string;
}

export interface BuildRecommendationsInput {
  leetcode: LeetCodeSnapshot | null;
  upcomingContests: ContestItem[];
  dailyGoal: number;
  dismissedIds?: readonly string[];
  nowMs?: number;
}

const CATEGORY_ORDER: Record<RecommendationCategory, number> = {
  contest_prep: 1,
  revision: 2,
  difficulty_progression: 3,
  consistency: 4,
};

const DAY_MS = 86_400_000;

function localDateKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/**
 * Pure, deterministic LeetCode-only daily practice recommendations.
 *
 * Honest scope rules:
 * - LeetCode's public GraphQL does NOT expose topic tags or failed attempts, so
 *   we never invent weak topics or fabricated problem IDs/URLs.
 * - Tie-breaking: score DESC → category order ASC → id ASC.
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
  const lc = input.leetcode;
  let solvedTodayCount: number | null = lc !== null ? 0 : null;
  let latestAcMs: number | null = null;

  if (lc) {
    const todaySlugs = new Set<string>();
    for (const sub of lc.recentAccepted) {
      const subMs = Date.parse(sub.submittedAt);
      if (Number.isFinite(subMs)) {
        if (latestAcMs === null || subMs > latestAcMs) latestAcMs = subMs;
        if (localDateKey(subMs) === todayKey) {
          todaySlugs.add(sub.titleSlug);
        }
      }
    }
    solvedTodayCount = todaySlugs.size;

    // 1. Difficulty progression on LeetCode's Easy / Medium / Hard distribution.
    if (lc.solved.total > 0) {
      const easyRatio = lc.solved.easy / lc.solved.total;
      const hardRatio = lc.solved.hard / lc.solved.total;
      if (easyRatio >= 0.6 && lc.solved.medium < lc.solved.easy) {
        add({
          id: 'lc-prog-medium',
          category: 'difficulty_progression',
          confidence: 'guidance',
          title: 'Step up to Medium problems',
          explanation: `${lc.solved.easy} of your ${lc.solved.total} solved problems are Easy. Try a Medium today to build pattern depth.`,
          score: 70,
          problemUrl: null,
          difficultyLabel: 'Medium',
        });
      } else if (lc.solved.medium >= 20 && hardRatio < 0.15) {
        add({
          id: 'lc-prog-hard',
          category: 'difficulty_progression',
          confidence: 'guidance',
          title: 'Attempt a Hard problem',
          explanation: `You have solved ${lc.solved.medium} Medium and ${lc.solved.hard} Hard problems. One focused Hard attempt stretches decomposition skills.`,
          score: 68,
          problemUrl: null,
          difficultyLabel: 'Hard',
        });
      } else {
        add({
          id: 'lc-prog-balanced',
          category: 'difficulty_progression',
          confidence: 'guidance',
          title: 'Keep a balanced Medium session',
          explanation: `Current split: ${lc.solved.easy} Easy · ${lc.solved.medium} Medium · ${lc.solved.hard} Hard. Aim for ${safeDailyGoal} problem${safeDailyGoal === 1 ? '' : 's'} today.`,
          score: 52,
          problemUrl: null,
          difficultyLabel: 'Medium',
        });
      }
    }

    // 2. Revision of an older recent accepted problem (≥7 days old).
    const revisionCandidate = lc.recentAccepted.find((sub) => {
      const subMs = Date.parse(sub.submittedAt);
      return Number.isFinite(subMs) && nowMs - subMs >= 7 * DAY_MS;
    });
    if (revisionCandidate) {
      const daysAgo = Math.floor((nowMs - Date.parse(revisionCandidate.submittedAt)) / DAY_MS);
      add({
        id: `lc-rev-${revisionCandidate.titleSlug}`,
        category: 'revision',
        confidence: 'evidence',
        title: revisionCandidate.title,
        explanation: `Accepted ${daysAgo} days ago. Re-solve it cleanly from memory to reinforce retention.`,
        score: 74,
        problemUrl: buildLeetCodeProblemUrl(revisionCandidate.titleSlug),
        difficultyLabel: null,
      });
    }
  }

  // 3. Upcoming LeetCode contest prep (within 72h).
  const nextContest = [...input.upcomingContests]
    .filter((c) => {
      const phase = classifyContestPhase(c.startAtUtc, c.endAtUtc, nowMs);
      const startMs = Date.parse(c.startAtUtc);
      return c.platform === 'leetcode' && phase === 'upcoming' && startMs - nowMs <= 72 * 3_600_000;
    })
    .sort((a, b) => Date.parse(a.startAtUtc) - Date.parse(b.startAtUtc))[0];

  if (nextContest) {
    const hoursAway = Math.max(
      1,
      Math.round((Date.parse(nextContest.startAtUtc) - nowMs) / 3_600_000),
    );
    add({
      id: `prep-leetcode-${nextContest.id}`,
      category: 'contest_prep',
      confidence: 'guidance',
      title: `Warm up for ${nextContest.name}`,
      explanation: `Starts in ~${hoursAway}h. Complete a timed Medium problem before the contest begins.`,
      score: 80,
      problemUrl: nextContest.url,
      difficultyLabel: null,
    });
  }

  // 4. Consistency nudge (≥3 days gap in recent accepted submissions).
  if (latestAcMs !== null && nowMs - latestAcMs >= 3 * DAY_MS) {
    const gapDays = Math.floor((nowMs - latestAcMs) / DAY_MS);
    add({
      id: 'consistency-gap',
      category: 'consistency',
      confidence: 'guidance',
      title: 'Rebuild your daily rhythm',
      explanation: `Your latest synced accepted submission was ${gapDays} days ago. Start with a quick warm-up today.`,
      score: 60,
      problemUrl: null,
      difficultyLabel: null,
    });
  }

  candidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const catDiff = CATEGORY_ORDER[a.category] - CATEGORY_ORDER[b.category];
    if (catDiff !== 0) return catDiff;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  const hasEnoughData = lc !== null || Boolean(nextContest);
  const dataNote = !lc
    ? 'Link and sync your LeetCode username to unlock grounded recommendations.'
    : 'Based deterministically on your synced LeetCode solved counts and recent accepted submissions (no AI; topic tags are not exposed by the public endpoint).';

  return {
    recommendations: candidates.slice(0, Math.min(Math.max(safeDailyGoal, 3), 5)),
    solvedTodayCount,
    dailyGoal: safeDailyGoal,
    hasEnoughData,
    dataNote,
  };
}
