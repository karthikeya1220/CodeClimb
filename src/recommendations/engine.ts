import { toLocalDateKey } from '@/analytics/engine';
import { classifyContestPhase } from '@/platforms/contests/normalize';
import type { ContestItem } from '@/platforms/contests/types';
import type { LeetCodeSnapshot } from '@/platforms/leetcode/types';
import { buildLeetCodeProblemUrl } from '@/platforms/summary';
import type { Difficulty } from '@/types';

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

export interface RecommendationCatalogProblem {
  id: string;
  title: string;
  difficulty: Difficulty;
  topics: string[];
}

export interface RecommendationReviewItem {
  id: number;
  title: string;
  dueDate: string;
  topic: string | null;
  done: boolean;
}

export interface BuildRecommendationsInput {
  leetcode: LeetCodeSnapshot | null;
  upcomingContests: ContestItem[];
  dailyGoal: number;
  dismissedIds?: readonly string[];
  nowMs?: number;
  /** Local problem catalog and solved slugs enable weakness-aware picks. */
  catalogProblems?: readonly RecommendationCatalogProblem[];
  solvedSlugs?: readonly string[];
  /** SM-2 queue items; due items are mixed into Today. */
  reviewItems?: readonly RecommendationReviewItem[];
}

const CATEGORY_ORDER: Record<RecommendationCategory, number> = {
  contest_prep: 1,
  revision: 2,
  difficulty_progression: 3,
  consistency: 4,
};

const DAY_MS = 86_400_000;

const DIFFICULTY_ORDER: Record<Difficulty, number> = { easy: 0, medium: 1, hard: 2 };

function slugifyTopic(topic: string): string {
  return topic
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function capitalize(value: string): string {
  return value.length > 0 ? value[0].toUpperCase() + value.slice(1) : value;
}

function targetDifficulty(lc: LeetCodeSnapshot | null): Difficulty {
  if (!lc || lc.solved.total <= 0) return 'medium';
  const easyRatio = lc.solved.easy / lc.solved.total;
  const hardRatio = lc.solved.hard / lc.solved.total;
  // Easy-heavy users whose mediums lag stay on medium — this guard must run
  // BEFORE the hard heuristic below, which would otherwise promote them.
  if (easyRatio >= 0.6 && lc.solved.medium < lc.solved.easy) return 'medium';
  if (lc.solved.medium >= 20 && hardRatio < 0.15) return 'hard';
  return 'medium';
}

/**
 * The revision pick shared by the daily list and Home's pinned nudge: the
 * first accepted submission at least `minAgeDays` old (feed order), or null.
 * One rule, one id (`lc-rev-<slug>`) — dismissing it anywhere dismisses it
 * everywhere.
 */
export function pickRevisionCandidate(
  accepted: readonly { titleSlug: string; title: string; submittedAt: string }[],
  nowMs: number,
  minAgeDays = 7,
): { titleSlug: string; title: string; submittedAt: string } | null {
  const cutoff = nowMs - minAgeDays * DAY_MS;
  return (
    accepted.find((sub) => {
      const ms = Date.parse(sub.submittedAt);
      return Number.isFinite(ms) && ms <= cutoff;
    }) ?? null
  );
}

/**
 * Pure, deterministic daily practice recommendations.
 *
 * Honest scope rules:
 * - Topic tags come from LeetCode's REAL catalog query
 *   (`problemsetQuestionList.topicTags`), and weakness is computed against
 *   locally recorded solves. Per-user failed attempts are not exposed by the
 *   public API and are never invented.
 * - Review items come from the local SM-2 queue; contest prep from synced
 *   contest schedules. No AI, no fabrication.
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

  const todayKey = toLocalDateKey(nowMs);
  const lc = input.leetcode;
  let solvedTodayCount: number | null = null;
  let latestAcMs: number | null = null;
  const targetDiff = targetDifficulty(lc);

  if (lc) {
    const todaySlugs = new Set<string>();
    for (const sub of lc.recentAccepted) {
      const subMs = Date.parse(sub.submittedAt);
      if (Number.isFinite(subMs)) {
        if (latestAcMs === null || subMs > latestAcMs) latestAcMs = subMs;
        if (toLocalDateKey(subMs) === todayKey) {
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

    // 2. Weakness-aware pick from the local catalog: lowest solved ratio topic
    // with at least one solved problem, then an unsolved problem there.
    const catalog = input.catalogProblems ?? [];
    const solved = new Set((input.solvedSlugs ?? []).map((slug) => slug.toLowerCase()));
    if (catalog.length > 0 && solved.size > 0) {
      const topicStats = new Map<string, { total: number; solved: number }>();
      for (const problem of catalog) {
        const isSolved = solved.has(problem.id.toLowerCase());
        for (const name of problem.topics) {
          const stat = topicStats.get(name) ?? { total: 0, solved: 0 };
          stat.total += 1;
          if (isSolved) stat.solved += 1;
          topicStats.set(name, stat);
        }
      }

      let weakest: { topic: string; total: number; solved: number; ratio: number } | null = null;
      for (const [topic, stat] of topicStats) {
        if (stat.solved < 1 || stat.solved >= stat.total) continue;
        const ratio = stat.solved / stat.total;
        if (
          weakest === null ||
          ratio < weakest.ratio - 1e-9 ||
          (Math.abs(ratio - weakest.ratio) <= 1e-9 &&
            (stat.total > weakest.total || (stat.total === weakest.total && topic < weakest.topic)))
        ) {
          weakest = { topic, total: stat.total, solved: stat.solved, ratio };
        }
      }

      if (weakest) {
        const candidatesInTopic = catalog
          .filter(
            (problem) =>
              problem.topics.includes(weakest.topic) && !solved.has(problem.id.toLowerCase()),
          )
          .sort((a, b) => {
            const aTarget = a.difficulty === targetDiff ? 0 : 1;
            const bTarget = b.difficulty === targetDiff ? 0 : 1;
            if (aTarget !== bTarget) return aTarget - bTarget;
            const diff = DIFFICULTY_ORDER[a.difficulty] - DIFFICULTY_ORDER[b.difficulty];
            if (diff !== 0) return diff;
            return a.id.localeCompare(b.id);
          });

        for (const problem of candidatesInTopic) {
          const recId = `lc-weak-${slugifyTopic(weakest.topic)}-${problem.id}`;
          if (dismissed.has(recId)) continue;
          add({
            id: recId,
            category: 'difficulty_progression',
            confidence: 'evidence',
            title: problem.title,
            explanation: `You solved ${weakest.solved} of ${weakest.total} ${weakest.topic} problems in your catalog. This pick strengthens that pattern.`,
            score: 75,
            problemUrl: buildLeetCodeProblemUrl(problem.id),
            difficultyLabel: capitalize(problem.difficulty),
          });
          break;
        }
      }
    }

    // 3. Revision of an older recent accepted problem (≥7 days old) — same
    // pick and id as Home's pinned nudge.
    const revisionCandidate = pickRevisionCandidate(lc.recentAccepted, nowMs);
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

  // 4. Mix due SM-2 review items into Today (max 2, oldest due first).
  // Dismissals are filtered BEFORE the cap so a dismissed top item cannot
  // crowd out an undismissed one further down the queue.
  const dueReviews = (input.reviewItems ?? [])
    .filter((item) => !item.done && item.dueDate <= todayKey && !dismissed.has(`sr-due-${item.id}`))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.id - b.id)
    .slice(0, 2);
  dueReviews.forEach((item, index) => {
    add({
      id: `sr-due-${item.id}`,
      category: 'revision',
      confidence: 'evidence',
      title: item.title,
      explanation: `Due for spaced review${item.topic ? ` in ${item.topic}` : ''}. Rate your recall to keep the pattern fresh.`,
      score: 78 - index * 3,
      problemUrl: null,
      difficultyLabel: null,
    });
  });

  // 5. Upcoming LeetCode contest prep (within 72h).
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

  // 6. Consistency nudge (≥3 days gap in recent accepted submissions).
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

  const hasEnoughData = lc !== null || Boolean(nextContest) || candidates.length > 0;
  // Never claim LeetCode history as a source when it was not synced.
  const dataNote = !lc
    ? candidates.length === 0
      ? 'Link and sync your LeetCode username to unlock grounded recommendations.'
      : 'Based on your due reviews and upcoming contests (no AI). Link LeetCode for history-based picks.'
    : 'Based deterministically on your synced LeetCode history, catalog progress, and due reviews (no AI).';

  return {
    recommendations: candidates.slice(0, Math.min(Math.max(safeDailyGoal, 3), 5)),
    solvedTodayCount,
    dailyGoal: safeDailyGoal,
    hasEnoughData,
    dataNote,
  };
}
