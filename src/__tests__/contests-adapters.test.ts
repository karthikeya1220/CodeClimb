import { fetchCodeChefContests, normalizeCodeChefContests } from '@/platforms/codechef/contests';
import {
  fetchCodeforcesContests,
  normalizeCodeforcesContests,
} from '@/platforms/codeforces/contests';
import { fetchLeetCodeContests, normalizeLeetCodeContests } from '@/platforms/leetcode/contests';

function mockResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

describe('contest adapters', () => {
  it('normalizes Codeforces contests and skips malformed entries', async () => {
    const rows = [
      { id: 2306, name: 'Hello 2027', startTimeSeconds: 1799159700, durationSeconds: 10800 },
      { id: -5, name: 'Bad ID', startTimeSeconds: 1799159700, durationSeconds: 7200 },
      { id: 2307, name: 'Zero dur', startTimeSeconds: 1799159700, durationSeconds: 0 },
    ];
    const items = normalizeCodeforcesContests(
      rows,
      '2026-12-30T10:00:00.000Z',
      Date.parse('2026-12-30T10:00:00.000Z'),
    );
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: '2306',
      platform: 'codeforces',
      source: 'official_api',
      url: 'https://codeforces.com/contest/2306',
    });

    const snap = await fetchCodeforcesContests({
      fetchImpl: jest.fn(async () => mockResponse({ status: 'OK', result: rows })),
    });
    expect(snap.contests).toHaveLength(1);
  });

  it('normalizes LeetCode contests and flags unofficial_graphql source', async () => {
    const rows = [
      {
        title: 'Biweekly Contest 199',
        titleSlug: 'biweekly-contest-199',
        startTime: 1798900200,
        duration: 5400,
      },
      { title: 'Invalid', titleSlug: '', startTime: 1798900200, duration: 5400 },
    ];
    const items = normalizeLeetCodeContests(
      rows,
      '2026-12-30T10:00:00.000Z',
      Date.parse('2026-12-30T10:00:00.000Z'),
    );
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: 'biweekly-contest-199',
      platform: 'leetcode',
      source: 'unofficial_graphql',
      url: 'https://leetcode.com/contest/biweekly-contest-199/',
    });

    const snap = await fetchLeetCodeContests({
      fetchImpl: jest.fn(async () => mockResponse({ data: { allContests: rows } })),
    });
    expect(snap.source).toBe('unofficial_graphql');
  });

  it('converts CodeChef offset ISO timestamps accurately to UTC (DST-safe)', async () => {
    const rows = [
      {
        contest_code: 'START272',
        contest_name: 'Starters 272',
        contest_start_date_iso: '2027-01-06T20:00:00+05:30',
        contest_end_date_iso: '2027-01-06T22:00:00+05:30',
      },
      {
        contest_code: 'BAD',
        contest_name: 'Bad Time',
        contest_start_date_iso: 'not-a-date',
        contest_end_date_iso: '2027-01-06T22:00:00+05:30',
      },
    ];
    const items = normalizeCodeChefContests(
      rows,
      '2026-12-30T10:00:00.000Z',
      Date.parse('2026-12-30T10:00:00.000Z'),
    );
    expect(items).toHaveLength(1);
    expect(items[0].startAtUtc).toBe('2027-01-06T14:30:00.000Z');
    expect(items[0].endAtUtc).toBe('2027-01-06T16:30:00.000Z');
    expect(items[0].durationSeconds).toBe(7200);
    expect(items[0].source).toBe('unofficial_json');

    const snap = await fetchCodeChefContests({
      fetchImpl: jest.fn(async () =>
        mockResponse({
          status: 'success',
          present_contests: [],
          future_contests: rows,
          past_contests: [],
        }),
      ),
    });
    expect(snap.contests).toHaveLength(1);
  });
});
