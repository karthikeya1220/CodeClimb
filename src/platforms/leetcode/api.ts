import { Platform } from 'react-native';
import type { LeetCodeErrorKind } from './types';

/**
 * Undocumented public LeetCode GraphQL endpoint.
 *
 * NOTE: This is NOT an officially documented/versioned public API. LeetCode
 * may alter the schema, rate-limit, or require authentication at any time.
 * Only unauthenticated public read queries are issued — no passwords, session
 * cookies, or browser tokens are ever requested or stored.
 */
export const LEETCODE_GRAPHQL_URL = 'https://leetcode.com/graphql';

export const DEFAULT_LEETCODE_TIMEOUT_MS = 12_000;
/**
 * Recent-accepted feed size. 10 undercounted days with more solves and
 * truncated streaks; 100 covers realistic daily volume while staying one
 * small GraphQL response.
 */
export const DEFAULT_RECENT_LIMIT = 100;

export class LeetCodeApiError extends Error {
  readonly kind: LeetCodeErrorKind;
  readonly httpStatus: number | null;

  constructor(
    message: string,
    kind: LeetCodeErrorKind,
    options: { httpStatus?: number | null } = {},
  ) {
    super(message);
    this.name = 'LeetCodeApiError';
    this.kind = kind;
    this.httpStatus = options.httpStatus ?? null;
  }
}

export interface RawLeetCodeDifficultyCount {
  difficulty?: string;
  count?: number;
}

export interface RawLeetCodeProfileResponse {
  matchedUser?: {
    username?: string;
    profile?: {
      ranking?: number | null;
    } | null;
    submitStatsGlobal?: {
      acSubmissionNum?: RawLeetCodeDifficultyCount[] | null;
    } | null;
  } | null;
  userContestRanking?: {
    rating?: number | null;
    globalRanking?: number | null;
    attendedContestsCount?: number | null;
  } | null;
  userContestRankingHistory?:
    | {
        attended?: boolean;
        rating?: number | null;
        ranking?: number | null;
        problemsSolved?: number | null;
        totalProblems?: number | null;
        finishTimeInSeconds?: number | null;
        contest?: {
          title?: string;
          titleSlug?: string;
          startTime?: number;
        } | null;
      }[]
    | null;
  recentAcSubmissionList?:
    | {
        id?: string | number;
        title?: string;
        titleSlug?: string;
        timestamp?: string | number;
      }[]
    | null;
}

export interface GraphQLEnvelope<T> {
  data?: T | null;
  errors?: { message?: string }[] | null;
}

export interface LeetCodeRequestOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  url?: string;
  recentLimit?: number;
}

const USER_PROFILE_QUERY = `
  query userProfile($username: String!, $limit: Int!) {
    matchedUser(username: $username) {
      username
      profile { ranking }
      submitStatsGlobal {
        acSubmissionNum { difficulty count }
      }
    }
    userContestRanking(username: $username) {
      rating
      globalRanking
      attendedContestsCount
    }
    userContestRankingHistory(username: $username) {
      attended
      rating
      ranking
      problemsSolved
      totalProblems
      finishTimeInSeconds
      contest {
        title
        titleSlug
        startTime
      }
    }
    recentAcSubmissionList(username: $username, limit: $limit) {
      id
      title
      titleSlug
      timestamp
    }
  }
`;

/**
 * Low-level GraphQL POST for the public LeetCode endpoint.
 *
 * Handles web CORS rejection, timeouts, rate limits, non-2xx responses, and
 * malformed JSON. Callers validate the `data`/`errors` payload themselves.
 */
export async function requestLeetCodeGraphQL<T>(
  query: string,
  variables: Record<string, unknown>,
  options: LeetCodeRequestOptions = {},
): Promise<{ envelope: GraphQLEnvelope<T>; httpStatus: number }> {
  const fetchImpl = options.fetchImpl ?? fetch;
  // Avoid firing doomed CORS preflight requests in browsers (Android/iOS work directly).
  if (Platform.OS === 'web' && !options.fetchImpl) {
    throw new LeetCodeApiError(
      'LeetCode blocks browser requests (CORS). Run on Android or iOS (Expo Go / dev build) to sync LeetCode.',
      'network',
    );
  }
  const timeoutMs = options.timeoutMs ?? DEFAULT_LEETCODE_TIMEOUT_MS;
  const url = options.url ?? LEETCODE_GRAPHQL_URL;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ query, variables }),
      signal: controller.signal,
    });
  } catch (cause) {
    if (cause instanceof Error && cause.name === 'AbortError') {
      throw new LeetCodeApiError('LeetCode request timed out. Please try again.', 'timeout');
    }
    if (Platform.OS === 'web') {
      throw new LeetCodeApiError(
        'LeetCode blocks browser requests (CORS). Run on Android or iOS (Expo Go / dev build) to sync LeetCode.',
        'network',
      );
    }
    throw new LeetCodeApiError(
      'Could not reach LeetCode. Check your internet connection.',
      'network',
    );
  } finally {
    clearTimeout(timer);
  }

  if (response.status === 429 || response.status === 503) {
    throw new LeetCodeApiError(
      'LeetCode rate limit or temporary outage. Please try again later.',
      'rate_limit',
      { httpStatus: response.status },
    );
  }

  let body: GraphQLEnvelope<T> | null = null;
  try {
    body = (await response.json()) as GraphQLEnvelope<T>;
  } catch {
    body = null;
  }

  if (!response.ok) {
    throw new LeetCodeApiError(
      `LeetCode returned HTTP ${response.status}.`,
      response.status >= 500 ? 'network' : 'api_error',
      { httpStatus: response.status },
    );
  }

  if (!body || typeof body !== 'object') {
    throw new LeetCodeApiError('Received a malformed response from LeetCode.', 'malformed', {
      httpStatus: response.status,
    });
  }

  return { envelope: body, httpStatus: response.status };
}

/**
 * Fetches public LeetCode profile, solved-problem breakdown, contest ranking,
 * and recent accepted submissions in a single GraphQL request.
 */
export async function fetchLeetCodeProfile(
  username: string,
  options: LeetCodeRequestOptions = {},
): Promise<RawLeetCodeProfileResponse> {
  const trimmed = username.trim();
  if (!trimmed) {
    throw new LeetCodeApiError('LeetCode username is required.', 'invalid_username');
  }

  const recentLimit = options.recentLimit ?? DEFAULT_RECENT_LIMIT;
  const { envelope: body, httpStatus } = await requestLeetCodeGraphQL<RawLeetCodeProfileResponse>(
    USER_PROFILE_QUERY,
    { username: trimmed, limit: recentLimit },
    options,
  );

  if (Array.isArray(body.errors) && body.errors.length > 0 && !body.data?.matchedUser) {
    const firstMsg = body.errors[0]?.message ?? 'LeetCode query failed.';
    if (/not exist|not found/i.test(firstMsg)) {
      throw new LeetCodeApiError(firstMsg, 'invalid_username', { httpStatus });
    }
    throw new LeetCodeApiError(firstMsg, 'api_error', { httpStatus });
  }

  if (!body.data || body.data.matchedUser === null || body.data.matchedUser === undefined) {
    throw new LeetCodeApiError(`LeetCode user "${trimmed}" was not found.`, 'invalid_username', {
      httpStatus,
    });
  }

  if (typeof body.data.matchedUser.username !== 'string' || !body.data.matchedUser.username) {
    throw new LeetCodeApiError('Received a malformed user profile from LeetCode.', 'malformed', {
      httpStatus,
    });
  }

  return body.data;
}
