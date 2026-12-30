import { trimContestHistory } from '@/platforms/contests/normalize';
import type { ContestItem, ContestSnapshot } from '@/platforms/contests/types';

/**
 * Undocumented public CodeChef contest listing JSON endpoint.
 *
 * NOTE: Unlike CodeChef user profiles (which lack a public JSON API), this
 * endpoint returned HTTP 200 JSON during live investigation. It is NOT an
 * officially documented/versioned API and may change or rate-limit at any time.
 */
export const CODECHEF_CONTESTS_URL =
  'https://www.codechef.com/api/list/contests/all?sort_by=START&sorting_order=asc&offset=0&mode=all';

interface RawCodeChefContest {
  contest_code?: string;
  contest_name?: string;
  contest_start_date_iso?: string;
  contest_end_date_iso?: string;
  contest_duration?: string | number;
}

export function normalizeCodeChefContests(
  rows: RawCodeChefContest[],
  fetchedAt = new Date().toISOString(),
  nowMs = Date.parse(fetchedAt),
): ContestItem[] {
  const items: ContestItem[] = [];
  for (const row of rows) {
    if (
      typeof row?.contest_code !== 'string' ||
      !row.contest_code.trim() ||
      typeof row.contest_name !== 'string' ||
      !row.contest_name.trim() ||
      typeof row.contest_start_date_iso !== 'string' ||
      typeof row.contest_end_date_iso !== 'string'
    ) {
      continue;
    }

    const startMs = Date.parse(row.contest_start_date_iso);
    const endMs = Date.parse(row.contest_end_date_iso);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
      continue;
    }

    const code = row.contest_code.trim();
    const durationSeconds = Math.round((endMs - startMs) / 1000);
    items.push({
      id: code,
      platform: 'codechef',
      name: row.contest_name.trim(),
      startAtUtc: new Date(startMs).toISOString(),
      endAtUtc: new Date(endMs).toISOString(),
      durationSeconds,
      url: /^[A-Za-z0-9_-]{2,32}$/.test(code) ? `https://www.codechef.com/${code}` : null,
      source: 'unofficial_json',
      fetchedAt,
    });
  }
  return trimContestHistory(items, nowMs);
}

export async function fetchCodeChefContests(
  options: { fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): Promise<ContestSnapshot> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 12_000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetchImpl(CODECHEF_CONTESTS_URL, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
  } catch (cause) {
    if (cause instanceof Error && cause.name === 'AbortError') {
      throw new Error('CodeChef contests request timed out.');
    }
    throw new Error('Could not reach CodeChef.');
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    throw new Error(`CodeChef returned HTTP ${response.status}.`);
  }

  const body = (await response.json()) as {
    status?: string;
    present_contests?: RawCodeChefContest[];
    future_contests?: RawCodeChefContest[];
    past_contests?: RawCodeChefContest[];
  };

  if (!body || body.status !== 'success') {
    throw new Error('Malformed CodeChef contest response.');
  }

  const combined: RawCodeChefContest[] = [
    ...(Array.isArray(body.present_contests) ? body.present_contests : []),
    ...(Array.isArray(body.future_contests) ? body.future_contests : []),
    ...(Array.isArray(body.past_contests) ? body.past_contests : []),
  ];

  const fetchedAt = new Date().toISOString();
  return {
    platform: 'codechef',
    source: 'unofficial_json',
    contests: normalizeCodeChefContests(combined, fetchedAt),
    fetchedAt,
  };
}
