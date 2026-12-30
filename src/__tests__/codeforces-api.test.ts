import {
  CodeforcesApiError,
  fetchUserInfo,
  fetchUserRating,
  fetchUserStatus,
} from '@/platforms/codeforces/api';

function mockResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

describe('codeforces api client', () => {
  it('parses a valid user.info response', async () => {
    const fetchImpl = jest.fn(async () =>
      mockResponse({
        status: 'OK',
        result: [
          {
            handle: 'Tourist',
            rating: 3900,
            maxRating: 4009,
            rank: 'legendary grandmaster',
            maxRank: 'legendary grandmaster',
            contribution: 100,
          },
        ],
      }),
    );

    const user = await fetchUserInfo('tourist', { fetchImpl });
    expect(user.handle).toBe('Tourist');
    expect(user.rating).toBe(3900);
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://codeforces.com/api/user.info?handles=tourist',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('rejects empty handles without hitting the network', async () => {
    const fetchImpl = jest.fn();
    await expect(fetchUserInfo('   ', { fetchImpl })).rejects.toMatchObject({
      name: 'CodeforcesApiError',
      kind: 'invalid_handle',
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('maps "not found" API failures to invalid_handle', async () => {
    const fetchImpl = jest.fn(async () =>
      mockResponse(
        {
          status: 'FAILED',
          comment: 'handles: User with handle no_such_user_xyz not found',
        },
        400,
      ),
    );

    await expect(fetchUserInfo('no_such_user_xyz', { fetchImpl })).rejects.toMatchObject({
      kind: 'invalid_handle',
      httpStatus: 400,
    });
  });

  it('maps HTTP 429 and API rate-limit comments to rate_limit', async () => {
    const fetch429 = jest.fn(async () => mockResponse({}, 429));
    await expect(fetchUserRating('tourist', { fetchImpl: fetch429 })).rejects.toMatchObject({
      kind: 'rate_limit',
      httpStatus: 429,
    });

    const fetchApiLimit = jest.fn(async () =>
      mockResponse({ status: 'FAILED', comment: 'Call limit exceeded' }, 400),
    );
    await expect(fetchUserStatus('tourist', { fetchImpl: fetchApiLimit })).rejects.toMatchObject({
      kind: 'rate_limit',
    });
  });

  it('distinguishes generic API errors from network and timeout failures', async () => {
    const fetchApiErr = jest.fn(async () =>
      mockResponse({ status: 'FAILED', comment: 'Internal error' }, 400),
    );
    await expect(fetchUserInfo('tourist', { fetchImpl: fetchApiErr })).rejects.toMatchObject({
      kind: 'api_error',
    });

    const fetchNetErr = jest.fn(async () => {
      throw new TypeError('Network request failed');
    });
    await expect(fetchUserInfo('tourist', { fetchImpl: fetchNetErr })).rejects.toMatchObject({
      kind: 'network',
    });

    const fetchAbort = jest.fn(async () => {
      const err = new Error('Aborted');
      err.name = 'AbortError';
      throw err;
    });
    await expect(fetchUserInfo('tourist', { fetchImpl: fetchAbort })).rejects.toMatchObject({
      kind: 'timeout',
    });
  });

  it('rejects malformed responses cleanly', async () => {
    const fetchBadJson = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError('Unexpected token');
      },
    })) as unknown as typeof fetch;

    await expect(fetchUserInfo('tourist', { fetchImpl: fetchBadJson })).rejects.toBeInstanceOf(
      CodeforcesApiError,
    );

    const fetchBadResult = jest.fn(async () =>
      mockResponse({ status: 'OK', result: 'not-an-array' }),
    );
    await expect(fetchUserRating('tourist', { fetchImpl: fetchBadResult })).rejects.toMatchObject({
      kind: 'malformed',
    });
  });
});
