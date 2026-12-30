import { Platform } from 'react-native';
import { trimContestHistory } from '@/platforms/contests/normalize';
import type { ContestItem, ContestSnapshot } from '@/platforms/contests/types';
import { DEFAULT_LEETCODE_TIMEOUT_MS, LEETCODE_GRAPHQL_URL } from '@/platforms/leetcode/api';

interface RawLeetCodeContest {
  title?: string;
  titleSlug?: string;
  startTime?: number;
  duration?: number;
}

const ALL_CONTESTS_QUERY = `
  query allContests {
    allContests {
      title
      titleSlug
      startTime
      duration
    }
  }
`;

export function normalizeLeetCodeContests(
  rows: RawLeetCodeContest[],
  fetchedAt = new Date().toISOString(),
  nowMs = Date.parse(fetchedAt),
): ContestItem[] {
  const items: ContestItem[] = [];
  for (const row of rows) {
    if (
      typeof row?.titleSlug !== 'string' ||
      !row.titleSlug.trim() ||
      typeof row.title !== 'string' ||
      !row.title.trim() ||
      typeof row.startTime !== 'number' ||
      !Number.isFinite(row.startTime) ||
      typeof row.duration !== 'number' ||
      !Number.isFinite(row.duration) ||
      row.duration <= 0
    ) {
      continue;
    }
    const slug = row.titleSlug.trim();
    const startMs = row.startTime * 1000;
    const endMs = startMs + row.duration * 1000;
    items.push({
      id: slug,
      platform: 'leetcode',
      name: row.title.trim(),
      startAtUtc: new Date(startMs).toISOString(),
      endAtUtc: new Date(endMs).toISOString(),
      durationSeconds: row.duration,
      url: /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ? `https://leetcode.com/contest/${slug}/` : null,
      source: 'unofficial_graphql',
      fetchedAt,
    });
  }
  return trimContestHistory(items, nowMs);
}

/**
 * Fetches contests from LeetCode's undocumented public GraphQL endpoint.
 * Availability and schema are not officially guaranteed.
 */
export async function fetchLeetCodeContests(
  options: { fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): Promise<ContestSnapshot> {
  const fetchImpl = options.fetchImpl ?? fetch;
  // Avoid firing doomed CORS preflight requests in browsers (Android/iOS work directly).
  if (Platform.OS === 'web' && !options.fetchImpl) {
    throw new Error(
      'LeetCode blocks browser requests (CORS). Open CodeClimb on Android or iOS to load LeetCode contests.',
    );
  }
  const timeoutMs = options.timeoutMs ?? DEFAULT_LEETCODE_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetchImpl(LEETCODE_GRAPHQL_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ query: ALL_CONTESTS_QUERY }),
      signal: controller.signal,
    });
  } catch (cause) {
    if (cause instanceof Error && cause.name === 'AbortError') {
      throw new Error('LeetCode contests request timed out.');
    }
    if (Platform.OS === 'web') {
      throw new Error(
        'LeetCode blocks browser requests (CORS). Open CodeClimb on Android or iOS to load LeetCode contests.',
      );
    }
    throw new Error('Could not reach LeetCode.');
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    throw new Error(`LeetCode returned HTTP ${response.status}.`);
  }

  const body = (await response.json()) as {
    data?: { allContests?: RawLeetCodeContest[] };
    errors?: { message?: string }[];
  };

  if (!body?.data || !Array.isArray(body.data.allContests)) {
    throw new Error(body?.errors?.[0]?.message ?? 'Malformed LeetCode contest response.');
  }

  const fetchedAt = new Date().toISOString();
  return {
    platform: 'leetcode',
    source: 'unofficial_graphql',
    contests: normalizeLeetCodeContests(body.data.allContests, fetchedAt),
    fetchedAt,
  };
}
