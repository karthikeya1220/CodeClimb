import type { CodeforcesErrorKind } from '@/platforms/types';

/** Official public Codeforces API base URL (no scraping, no proxy). */
export const CODEFORCES_API_BASE = 'https://codeforces.com/api';

/** Default per-request timeout in milliseconds. */
export const DEFAULT_TIMEOUT_MS = 12_000;

/** Default number of submissions fetched per sync (prevents unbounded payloads on mobile). */
export const DEFAULT_STATUS_COUNT = 1_000;

/** Minimum gap between sequential Codeforces requests (API allows ~1 req / 2s). */
export const CODEFORCES_REQUEST_GAP_MS = 2_100;

export class CodeforcesApiError extends Error {
  readonly kind: CodeforcesErrorKind;
  readonly httpStatus: number | null;

  constructor(
    message: string,
    kind: CodeforcesErrorKind,
    options: { httpStatus?: number | null } = {},
  ) {
    super(message);
    this.name = 'CodeforcesApiError';
    this.kind = kind;
    this.httpStatus = options.httpStatus ?? null;
  }
}

/* ------------------------------------------------------------------ */
/* Raw Codeforces wire types (subset we read and validate)             */
/* ------------------------------------------------------------------ */

export interface RawCodeforcesUser {
  handle: string;
  rating?: number;
  maxRating?: number;
  rank?: string;
  maxRank?: string;
  contribution?: number;
  titlePhoto?: string;
}

export interface RawCodeforcesRatingChange {
  contestId: number;
  contestName: string;
  handle: string;
  rank: number;
  ratingUpdateTimeSeconds: number;
  oldRating: number;
  newRating: number;
}

export interface RawCodeforcesProblem {
  contestId?: number;
  problemsetName?: string;
  index: string;
  name: string;
  rating?: number;
  tags?: string[];
}

export interface RawCodeforcesSubmission {
  id: number;
  contestId?: number;
  creationTimeSeconds: number;
  problem: RawCodeforcesProblem;
  programmingLanguage: string;
  verdict?: string;
}

interface RawEnvelope<T> {
  status: string;
  comment?: string;
  result?: T;
}

export interface CodeforcesRequestOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  baseUrl?: string;
}

async function requestCodeforces<T>(
  path: string,
  options: CodeforcesRequestOptions = {},
): Promise<T> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const baseUrl = options.baseUrl ?? CODEFORCES_API_BASE;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetchImpl(`${baseUrl}${path}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
  } catch (cause) {
    if (cause instanceof Error && cause.name === 'AbortError') {
      throw new CodeforcesApiError('Codeforces request timed out. Please try again.', 'timeout');
    }
    throw new CodeforcesApiError(
      'Could not reach Codeforces. Check your internet connection.',
      'network',
    );
  } finally {
    clearTimeout(timer);
  }

  let body: RawEnvelope<T> | null = null;
  try {
    body = (await response.json()) as RawEnvelope<T>;
  } catch {
    body = null;
  }

  if (response.status === 429 || response.status === 503) {
    throw new CodeforcesApiError(
      'Codeforces rate limit reached. Wait a few seconds and try again.',
      'rate_limit',
      { httpStatus: response.status },
    );
  }

  // Codeforces frequently returns HTTP 400 with `{ status: "FAILED", comment: "handles: User with handle X not found" }`.
  if (body && body.status === 'FAILED') {
    const comment = typeof body.comment === 'string' ? body.comment : 'Codeforces API error.';
    if (/not found/i.test(comment)) {
      throw new CodeforcesApiError(comment, 'invalid_handle', { httpStatus: response.status });
    }
    if (/limit exceeded/i.test(comment)) {
      throw new CodeforcesApiError(
        'Codeforces rate limit reached. Wait a few seconds and try again.',
        'rate_limit',
        { httpStatus: response.status },
      );
    }
    throw new CodeforcesApiError(comment, 'api_error', { httpStatus: response.status });
  }

  if (!response.ok) {
    throw new CodeforcesApiError(
      `Codeforces returned HTTP ${response.status}.`,
      response.status === 400 ? 'api_error' : 'network',
      { httpStatus: response.status },
    );
  }

  if (!body || body.status !== 'OK' || !('result' in body) || body.result === undefined) {
    throw new CodeforcesApiError('Received a malformed response from Codeforces.', 'malformed', {
      httpStatus: response.status,
    });
  }

  return body.result;
}

/**
 * Verifies a Codeforces handle via `user.info` and returns its public profile.
 * Throws `CodeforcesApiError` with `kind: 'invalid_handle'` when not found.
 */
export async function fetchUserInfo(
  handle: string,
  options?: CodeforcesRequestOptions,
): Promise<RawCodeforcesUser> {
  const trimmed = handle.trim();
  if (!trimmed) {
    throw new CodeforcesApiError('Codeforces handle is required.', 'invalid_handle');
  }
  const encoded = encodeURIComponent(trimmed);
  const result = await requestCodeforces<RawCodeforcesUser[]>(
    `/user.info?handles=${encoded}`,
    options,
  );
  if (!Array.isArray(result) || result.length === 0 || typeof result[0]?.handle !== 'string') {
    throw new CodeforcesApiError('Received a malformed user profile from Codeforces.', 'malformed');
  }
  return result[0];
}

/** Fetches rated contest history via `user.rating`. Returns `[]` for unrated users. */
export async function fetchUserRating(
  handle: string,
  options?: CodeforcesRequestOptions,
): Promise<RawCodeforcesRatingChange[]> {
  const encoded = encodeURIComponent(handle.trim());
  const result = await requestCodeforces<RawCodeforcesRatingChange[]>(
    `/user.rating?handle=${encoded}`,
    options,
  );
  if (!Array.isArray(result)) {
    throw new CodeforcesApiError('Received malformed rating history from Codeforces.', 'malformed');
  }
  return result;
}

/**
 * Fetches recent submissions via `user.status` (paginated by `from`/`count`).
 */
export async function fetchUserStatus(
  handle: string,
  options?: CodeforcesRequestOptions & { from?: number; count?: number },
): Promise<RawCodeforcesSubmission[]> {
  const encoded = encodeURIComponent(handle.trim());
  const from = options?.from ?? 1;
  const count = options?.count ?? DEFAULT_STATUS_COUNT;
  const result = await requestCodeforces<RawCodeforcesSubmission[]>(
    `/user.status?handle=${encoded}&from=${from}&count=${count}`,
    options,
  );
  if (!Array.isArray(result)) {
    throw new CodeforcesApiError(
      'Received malformed submission history from Codeforces.',
      'malformed',
    );
  }
  return result;
}
