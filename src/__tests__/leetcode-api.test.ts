import { fetchLeetCodeProfile, LeetCodeApiError } from '@/platforms/leetcode/api';

function mockResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

describe('leetcode api client', () => {
  it('parses a valid GraphQL profile response', async () => {
    const fetchImpl = jest.fn(async () =>
      mockResponse({
        data: {
          matchedUser: {
            username: 'Lee215',
            profile: { ranking: 94712 },
            submitStatsGlobal: {
              acSubmissionNum: [
                { difficulty: 'All', count: 725 },
                { difficulty: 'Easy', count: 129 },
                { difficulty: 'Medium', count: 438 },
                { difficulty: 'Hard', count: 158 },
              ],
            },
          },
          userContestRanking: {
            rating: 2204.3,
            globalRanking: 7738,
            attendedContestsCount: 27,
          },
          recentAcSubmissionList: [
            { id: '1', title: 'Two Sum', titleSlug: 'two-sum', timestamp: '1700000000' },
          ],
        },
      }),
    );

    const raw = await fetchLeetCodeProfile('lee215', { fetchImpl });
    expect(raw.matchedUser?.username).toBe('Lee215');
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://leetcode.com/graphql',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('rejects blank usernames without hitting the network', async () => {
    const fetchImpl = jest.fn();
    await expect(fetchLeetCodeProfile('  ', { fetchImpl })).rejects.toMatchObject({
      kind: 'invalid_username',
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('maps null matchedUser and "not exist" GraphQL errors to invalid_username', async () => {
    const fetchNull = jest.fn(async () => mockResponse({ data: { matchedUser: null } }));
    await expect(
      fetchLeetCodeProfile('nobody_here', { fetchImpl: fetchNull }),
    ).rejects.toMatchObject({ kind: 'invalid_username' });

    const fetchErr = jest.fn(async () =>
      mockResponse({ errors: [{ message: 'That user does not exist.' }], data: {} }),
    );
    await expect(
      fetchLeetCodeProfile('nobody_here', { fetchImpl: fetchErr }),
    ).rejects.toMatchObject({ kind: 'invalid_username' });
  });

  it('maps HTTP 429/503, network, timeout, and malformed JSON cleanly', async () => {
    await expect(
      fetchLeetCodeProfile('u', { fetchImpl: jest.fn(async () => mockResponse({}, 429)) }),
    ).rejects.toMatchObject({ kind: 'rate_limit', httpStatus: 429 });

    await expect(
      fetchLeetCodeProfile('u', {
        fetchImpl: jest.fn(async () => {
          throw new TypeError('Network request failed');
        }),
      }),
    ).rejects.toMatchObject({ kind: 'network' });

    await expect(
      fetchLeetCodeProfile('u', {
        fetchImpl: jest.fn(async () => {
          const err = new Error('Aborted');
          err.name = 'AbortError';
          throw err;
        }),
      }),
    ).rejects.toMatchObject({ kind: 'timeout' });

    const fetchBadJson = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError('Unexpected token');
      },
    })) as unknown as typeof fetch;
    await expect(fetchLeetCodeProfile('u', { fetchImpl: fetchBadJson })).rejects.toBeInstanceOf(
      LeetCodeApiError,
    );
  });
});
