import { CODEFORCES_API_BASE, DEFAULT_TIMEOUT_MS } from '@/platforms/codeforces/api';
import { trimContestHistory } from '@/platforms/contests/normalize';
import type { ContestItem, ContestSnapshot } from '@/platforms/contests/types';

interface RawCodeforcesContest {
  id?: number;
  name?: string;
  phase?: string;
  durationSeconds?: number;
  startTimeSeconds?: number;
}

export function normalizeCodeforcesContests(
  rows: RawCodeforcesContest[],
  fetchedAt = new Date().toISOString(),
  nowMs = Date.parse(fetchedAt),
): ContestItem[] {
  const items: ContestItem[] = [];
  for (const row of rows) {
    if (
      typeof row?.id !== 'number' ||
      !Number.isInteger(row.id) ||
      row.id <= 0 ||
      typeof row.name !== 'string' ||
      !row.name.trim() ||
      typeof row.startTimeSeconds !== 'number' ||
      !Number.isFinite(row.startTimeSeconds) ||
      typeof row.durationSeconds !== 'number' ||
      !Number.isFinite(row.durationSeconds) ||
      row.durationSeconds <= 0
    ) {
      continue;
    }
    const startMs = row.startTimeSeconds * 1000;
    const endMs = startMs + row.durationSeconds * 1000;
    items.push({
      id: String(row.id),
      platform: 'codeforces',
      name: row.name.trim(),
      startAtUtc: new Date(startMs).toISOString(),
      endAtUtc: new Date(endMs).toISOString(),
      durationSeconds: row.durationSeconds,
      url: `https://codeforces.com/contest/${row.id}`,
      source: 'official_api',
      fetchedAt,
    });
  }
  return trimContestHistory(items, nowMs);
}

/**
 * Fetches contests from the official public Codeforces `contest.list` API.
 */
export async function fetchCodeforcesContests(
  options: { fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): Promise<ContestSnapshot> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetchImpl(`${CODEFORCES_API_BASE}/contest.list?gym=false`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
  } catch (cause) {
    if (cause instanceof Error && cause.name === 'AbortError') {
      throw new Error('Codeforces contests request timed out.');
    }
    throw new Error('Could not reach Codeforces.');
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    throw new Error(`Codeforces returned HTTP ${response.status}.`);
  }

  const body = (await response.json()) as {
    status?: string;
    comment?: string;
    result?: RawCodeforcesContest[];
  };

  if (!body || body.status !== 'OK' || !Array.isArray(body.result)) {
    throw new Error(body?.comment ?? 'Malformed Codeforces contest response.');
  }

  const fetchedAt = new Date().toISOString();
  return {
    platform: 'codeforces',
    source: 'official_api',
    contests: normalizeCodeforcesContests(body.result, fetchedAt),
    fetchedAt,
  };
}
