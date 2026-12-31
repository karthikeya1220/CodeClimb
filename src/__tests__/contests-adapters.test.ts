import { fetchLeetCodeContests, normalizeLeetCodeContests } from '@/platforms/leetcode/contests';

function mockResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

describe('LeetCode contest adapter', () => {
  it('normalizes LeetCode contests, skips malformed entries, and flags unofficial_graphql source', async () => {
    const rows = [
      {
        title: 'Biweekly Contest 199',
        titleSlug: 'biweekly-contest-199',
        startTime: 1798900200,
        duration: 5400,
      },
      { title: 'Invalid', titleSlug: '', startTime: 1798900200, duration: 5400 },
      { title: 'Zero dur', titleSlug: 'zero-dur', startTime: 1798900200, duration: 0 },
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
    expect(snap.contests).toHaveLength(1);
  });
});
