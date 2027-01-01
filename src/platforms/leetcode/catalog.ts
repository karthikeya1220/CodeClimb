import type { Problem } from '@/types';
import { LeetCodeApiError, requestLeetCodeGraphQL, type LeetCodeRequestOptions } from './api';
import { normalizeCatalogQuestions } from './normalize';

/** LeetCode caps `problemsetQuestionList` at 100 questions per request. */
export const CATALOG_PAGE_LIMIT = 100;
/** Guard against runaway loops (60 pages = 6,000 problems, above today's total). */
export const CATALOG_MAX_PAGES = 60;
export const CATALOG_FETCH_CONCURRENCY = 4;

export interface RawCatalogQuestion {
  title?: string;
  titleSlug?: string;
  difficulty?: string;
  acRate?: number;
  topicTags?: { name?: string }[] | null;
  isPaidOnly?: boolean;
}

interface RawCatalogResponse {
  problemsetQuestionList?: {
    total?: number;
    questions?: RawCatalogQuestion[] | null;
  } | null;
}

const PROBLEM_LIST_QUERY = `
  query problemsetQuestionList($categorySlug: String, $limit: Int, $skip: Int, $filters: QuestionListFilterInput) {
    problemsetQuestionList: questionList(
      categorySlug: $categorySlug
      limit: $limit
      skip: $skip
      filters: $filters
    ) {
      total: totalNum
      questions: data {
        title
        titleSlug
        difficulty
        acRate
        topicTags { name }
        isPaidOnly
      }
    }
  }
`;

export interface CatalogPage {
  total: number;
  questions: RawCatalogQuestion[];
}

/** Attempts per page on a rate-limit before giving up. */
export const CATALOG_RETRY_ATTEMPTS = 3;
/** First retry delay; doubles each attempt (500ms, 1s). */
export const CATALOG_RETRY_BASE_DELAY_MS = 500;

type CatalogFetchOptions = LeetCodeRequestOptions & {
  /** Test seam: replaces the real sleep between retries. */
  sleep?: (ms: number) => Promise<void>;
};

/**
 * Retries one page fetch with exponential backoff while LeetCode is rate
 * limiting (429/503). Other error kinds are NOT retried — they are
 * deterministic and retrying would just hammer the API.
 */
async function withCatalogRetry<T>(fn: () => Promise<T>, options: CatalogFetchOptions): Promise<T> {
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      const retriable = error instanceof LeetCodeApiError && error.kind === 'rate_limit';
      if (!retriable || attempt >= CATALOG_RETRY_ATTEMPTS - 1) throw error;
      await sleep(CATALOG_RETRY_BASE_DELAY_MS * 2 ** attempt);
    }
  }
}

/**
 * Partial result of an interrupted run, kept in memory so the next attempt
 * resumes at the first missing page instead of restarting at skip=0. Only
 * reused when the page geometry matches; cleared on success.
 */
interface PartialCatalog {
  pageSize: number;
  pages: number;
  raw: RawCatalogQuestion[];
  nextSkip: number;
}
let partialCatalog: PartialCatalog | null = null;

export async function fetchLeetCodeCatalogPage(
  skip: number,
  limit: number,
  options: LeetCodeRequestOptions = {},
): Promise<CatalogPage> {
  const { envelope: body, httpStatus } = await requestLeetCodeGraphQL<RawCatalogResponse>(
    PROBLEM_LIST_QUERY,
    { categorySlug: '', limit, skip, filters: {} },
    options,
  );

  if (Array.isArray(body.errors) && body.errors.length > 0 && !body.data?.problemsetQuestionList) {
    throw new LeetCodeApiError(
      body.errors[0]?.message ?? 'LeetCode problem list query failed.',
      'api_error',
      { httpStatus },
    );
  }

  const list = body.data?.problemsetQuestionList;
  if (!list || typeof list.total !== 'number' || !Array.isArray(list.questions)) {
    throw new LeetCodeApiError('Received a malformed problem list from LeetCode.', 'malformed', {
      httpStatus,
    });
  }

  return { total: list.total, questions: list.questions };
}

/**
 * Fetches the full public LeetCode problem catalog, page by page (in small
 * concurrent batches), and returns normalized problems in LeetCode's order.
 *
 * Pages are retried on rate limits, and an interrupted run keeps its pages in
 * memory so the next call resumes at the first missing page.
 */
export async function fetchLeetCodeCatalog(
  options: CatalogFetchOptions & { pageSize?: number; maxPages?: number } = {},
): Promise<Problem[]> {
  const pageSize = Math.min(
    Math.max(1, options.pageSize ?? CATALOG_PAGE_LIMIT),
    CATALOG_PAGE_LIMIT,
  );
  const maxPages = Math.max(1, options.maxPages ?? CATALOG_MAX_PAGES);

  const resumable =
    partialCatalog && partialCatalog.pageSize === pageSize && partialCatalog.pages <= maxPages
      ? partialCatalog
      : null;

  let pages: number;
  let raw: RawCatalogQuestion[];
  const skips: number[] = [];

  if (resumable && resumable.nextSkip > 0) {
    pages = resumable.pages;
    raw = [...resumable.raw];
    for (let skip = resumable.nextSkip; skip < pages * pageSize; skip += pageSize) {
      skips.push(skip);
    }
  } else {
    const first = await withCatalogRetry(
      () => fetchLeetCodeCatalogPage(0, pageSize, options),
      options,
    );
    pages = Math.min(Math.ceil(Math.max(first.total, 1) / pageSize), maxPages);
    raw = [...first.questions];
    for (let page = 1; page < pages; page += 1) {
      skips.push(page * pageSize);
    }
  }

  for (let i = 0; i < skips.length; i += CATALOG_FETCH_CONCURRENCY) {
    const batch = skips.slice(i, i + CATALOG_FETCH_CONCURRENCY);
    const results = await Promise.allSettled(
      batch.map((skip) =>
        withCatalogRetry(() => fetchLeetCodeCatalogPage(skip, pageSize, options), options),
      ),
    );
    let firstFailure = -1;
    for (let j = 0; j < results.length; j += 1) {
      const result = results[j];
      if (result.status === 'fulfilled') {
        if (firstFailure === -1) raw.push(...result.value.questions);
      } else if (firstFailure === -1) {
        firstFailure = j;
      }
    }
    if (firstFailure !== -1) {
      // Keep everything up to the first missing page so the next attempt
      // resumes there instead of re-fetching from skip=0.
      partialCatalog = { pageSize, pages, raw, nextSkip: batch[firstFailure] };
      throw (results[firstFailure] as PromiseRejectedResult).reason;
    }
  }

  partialCatalog = null;

  // Truncation is deliberate: if `total` exceeds `maxPages * pageSize`, the
  // rows beyond the cap are dropped (CATALOG_MAX_PAGES is above LeetCode's
  // current total, so this only guards against runaway pagination).
  const seen = new Set<string>();
  const problems: Problem[] = [];
  for (const problem of normalizeCatalogQuestions(raw)) {
    if (seen.has(problem.id)) continue;
    seen.add(problem.id);
    problems.push(problem);
  }
  return problems;
}
