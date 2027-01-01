import type { AppDatabase } from '@/db';
import { estimateMinutesForDifficulty } from '@/platforms/leetcode/normalize';
import type { Difficulty, Problem } from '@/types';

/** Refresh the cached catalog weekly; it changes slowly. */
export const CATALOG_TTL_MS = 7 * 86_400_000;

interface CatalogRow {
  slug: string;
  title: string;
  difficulty: string;
  acceptance: number;
  topics: string;
  is_paid_only?: number;
  fetched_at?: string;
}

interface SolvedRow {
  slug: string;
}

function parseTopics(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : [];
  } catch {
    return [];
  }
}

function toDifficulty(raw: string): Difficulty {
  return raw === 'easy' || raw === 'hard' ? raw : 'medium';
}

/**
 * Atomically replaces the cached catalog. Delete + insert run inside one
 * transaction so a failure never leaves a half-written catalog behind.
 */
export async function saveProblemCatalog(
  db: AppDatabase,
  problems: Problem[],
  fetchedAt: string,
): Promise<void> {
  const BATCH_SIZE = 100;
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM problem_catalog');
    for (let start = 0; start < problems.length; start += BATCH_SIZE) {
      const chunk = problems.slice(start, start + BATCH_SIZE);
      const placeholders = chunk.map(() => '(?, ?, ?, ?, ?, ?, ?, ?)').join(', ');
      const params: (string | number)[] = [];
      chunk.forEach((problem, offset) => {
        params.push(
          problem.id,
          problem.title,
          problem.difficulty,
          problem.acceptance,
          JSON.stringify(problem.topics),
          problem.isPaidOnly ? 1 : 0,
          start + offset,
          fetchedAt,
        );
      });
      await db.runAsync(
        `INSERT INTO problem_catalog (slug, title, difficulty, acceptance, topics, is_paid_only, position, fetched_at) VALUES ${placeholders}`,
        ...params,
      );
    }
  });
}

export async function loadProblemCatalog(db: AppDatabase): Promise<{
  problems: Problem[];
  fetchedAt: string | null;
}> {
  const rows = await db.getAllAsync<CatalogRow>(
    'SELECT slug, title, difficulty, acceptance, topics, is_paid_only, fetched_at FROM problem_catalog ORDER BY position ASC',
  );
  const problems: Problem[] = rows.map((row) => {
    const difficulty = toDifficulty(row.difficulty);
    return {
      id: row.slug,
      title: row.title,
      platform: 'leetcode',
      difficulty,
      topics: parseTopics(row.topics),
      acceptance: Number.isFinite(row.acceptance)
        ? Math.min(100, Math.max(0, Math.round(row.acceptance)))
        : 0,
      estimatedMinutes: estimateMinutesForDifficulty(difficulty),
      ...(row.is_paid_only === 1 ? { isPaidOnly: true } : {}),
    };
  });
  const fetchedAt = rows.length > 0 ? (rows[0].fetched_at ?? null) : null;
  return { problems, fetchedAt };
}

export function isCatalogStale(fetchedAt: string | null, nowMs = Date.now()): boolean {
  if (!fetchedAt) return true;
  const fetchedMs = Date.parse(fetchedAt);
  if (!Number.isFinite(fetchedMs)) return true;
  return nowMs - fetchedMs >= CATALOG_TTL_MS;
}

/**
 * Records accepted submissions as solved problems for a user. Idempotent:
 * re-syncing the same feed never duplicates rows.
 */
export async function recordSolvedProblems(
  db: AppDatabase,
  userId: string,
  submissions: { titleSlug: string; title: string; submittedAt: string }[],
): Promise<number> {
  let inserted = 0;
  for (const submission of submissions) {
    if (!submission.titleSlug) continue;
    const result = await db.runAsync(
      'INSERT OR IGNORE INTO solved_problems (user_id, slug, title, solved_at) VALUES (?, ?, ?, ?)',
      userId,
      submission.titleSlug,
      submission.title,
      submission.submittedAt,
    );
    inserted += result.changes;
  }
  return inserted;
}

export async function loadSolvedProblemSlugs(db: AppDatabase, userId: string): Promise<string[]> {
  const rows = await db.getAllAsync<SolvedRow>(
    'SELECT slug FROM solved_problems WHERE user_id = ? ORDER BY solved_at DESC',
    userId,
  );
  return rows.map((row) => row.slug);
}
