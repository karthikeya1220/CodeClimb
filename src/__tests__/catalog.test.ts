import { isCatalogStale } from '@/db/catalog';
import { LeetCodeApiError } from '@/platforms/leetcode/api';
import { fetchLeetCodeCatalog } from '@/platforms/leetcode/catalog';
import { normalizeCatalogQuestions } from '@/platforms/leetcode/normalize';

function mockResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

describe('normalizeCatalogQuestions', () => {
  it('maps LeetCode catalog rows into Problems', () => {
    const problems = normalizeCatalogQuestions([
      {
        title: 'Two Sum',
        titleSlug: 'two-sum',
        difficulty: 'Easy',
        acRate: 58.288,
        topicTags: [{ name: 'Array' }, { name: 'Hash Table' }, { name: 'Array' }],
      },
      {
        title: 'LRU Cache',
        titleSlug: 'lru-cache',
        difficulty: 'Medium',
        acRate: 44.9,
        topicTags: [{ name: 'Design' }],
      },
      {
        title: 'Trapping Rain Water',
        titleSlug: 'trapping-rain-water',
        difficulty: 'Hard',
        acRate: 60.2,
        topicTags: null,
      },
    ]);

    expect(problems).toEqual([
      {
        id: 'two-sum',
        title: 'Two Sum',
        platform: 'leetcode',
        difficulty: 'easy',
        topics: ['Array', 'Hash Table'],
        acceptance: 58,
        estimatedMinutes: 15,
      },
      {
        id: 'lru-cache',
        title: 'LRU Cache',
        platform: 'leetcode',
        difficulty: 'medium',
        topics: ['Design'],
        acceptance: 45,
        estimatedMinutes: 25,
      },
      {
        id: 'trapping-rain-water',
        title: 'Trapping Rain Water',
        platform: 'leetcode',
        difficulty: 'hard',
        topics: [],
        acceptance: 60,
        estimatedMinutes: 40,
      },
    ]);
  });

  it('drops invalid rows and clamps acceptance rates', () => {
    const problems = normalizeCatalogQuestions([
      { title: '', titleSlug: 'empty' },
      { title: 'Bad Slug', titleSlug: 'Not A Slug', difficulty: 'Easy' },
      { title: 'Unknown Difficulty', titleSlug: 'unknown', difficulty: 'Insane' },
      { title: 'Clamped', titleSlug: 'clamped', difficulty: 'Easy', acRate: 250 },
    ]);

    expect(problems.map((p) => p.id)).toEqual(['clamped']);
    expect(problems[0].acceptance).toBe(100);
  });
});

describe('fetchLeetCodeCatalog', () => {
  it('paginates until total and de-duplicates by slug', async () => {
    const fetchImpl = jest.fn(async (_url: unknown, init?: RequestInit) => {
      const { variables } = JSON.parse(String(init?.body)) as {
        variables: { skip: number; limit: number };
      };
      const all = [
        { title: 'A', titleSlug: 'a', difficulty: 'Easy', acRate: 50, topicTags: [] },
        { title: 'B', titleSlug: 'b', difficulty: 'Medium', acRate: 40, topicTags: [] },
        { title: 'C', titleSlug: 'c', difficulty: 'Hard', acRate: 30, topicTags: [] },
      ];
      return mockResponse({
        data: {
          problemsetQuestionList: {
            total: 4,
            questions: variables.skip === 0 ? all.slice(0, 2) : all.slice(1),
          },
        },
      });
    });

    const problems = await fetchLeetCodeCatalog({
      fetchImpl: fetchImpl as unknown as typeof fetch,
      pageSize: 2,
    });

    expect(problems.map((p) => p.id)).toEqual(['a', 'b', 'c']);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const secondBody = JSON.parse(String(fetchImpl.mock.calls[1]?.[1]?.body)) as {
      variables: { skip: number };
    };
    expect(secondBody.variables.skip).toBe(2);
  });

  it('throws a malformed error when the payload is wrong', async () => {
    const fetchImpl = jest.fn(async () => mockResponse({ data: { problemsetQuestionList: null } }));
    const failing = fetchLeetCodeCatalog({ fetchImpl: fetchImpl as unknown as typeof fetch });
    await expect(failing).rejects.toBeInstanceOf(LeetCodeApiError);
    await expect(failing).rejects.toMatchObject({ kind: 'malformed' });
  });

  it('retries a rate-limited page with backoff before succeeding', async () => {
    const sleep = jest.fn(async () => undefined);
    let attempts = 0;
    const fetchImpl = jest.fn(async () => {
      attempts += 1;
      if (attempts <= 2) return mockResponse({}, 429);
      return mockResponse({
        data: {
          problemsetQuestionList: {
            total: 2,
            questions: [
              { title: 'A', titleSlug: 'a', difficulty: 'Easy', acRate: 50, topicTags: [] },
            ],
          },
        },
      });
    });

    const problems = await fetchLeetCodeCatalog({
      fetchImpl: fetchImpl as unknown as typeof fetch,
      pageSize: 2,
      sleep,
    });

    expect(problems.map((p) => p.id)).toEqual(['a']);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenNthCalledWith(1, 500);
    expect(sleep).toHaveBeenNthCalledWith(2, 1000);
  });

  it('resumes from the first missing page instead of restarting at skip=0', async () => {
    const sleep = jest.fn(async () => undefined);
    const all = ['a', 'b', 'c', 'd'].map((slug, i) => ({
      title: slug.toUpperCase(),
      titleSlug: slug,
      difficulty: 'Easy' as const,
      acRate: 50,
      topicTags: [],
    }));
    let skipTwoFails = true;
    const fetchImpl = jest.fn(async (_url: unknown, init?: RequestInit) => {
      const { variables } = JSON.parse(String(init?.body)) as {
        variables: { skip: number };
      };
      if (variables.skip === 2 && skipTwoFails) return mockResponse({}, 429);
      return mockResponse({
        data: {
          problemsetQuestionList: {
            total: 4,
            questions: variables.skip === 0 ? all.slice(0, 2) : all.slice(2),
          },
        },
      });
    });
    const opts = {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      pageSize: 2,
      sleep,
    };

    // First run: page 0 lands, page 1 (skip=2) exhausts its retries.
    await expect(fetchLeetCodeCatalog(opts)).rejects.toMatchObject({ kind: 'rate_limit' });
    const skipsAfterFailure = fetchImpl.mock.calls.map(
      (call) =>
        (JSON.parse(String((call[1] as RequestInit)?.body)) as { variables: { skip: number } })
          .variables.skip,
    );
    expect(skipsAfterFailure).toEqual([0, 2, 2, 2]);

    // Second run resumes at skip=2 only — page 0 is never re-fetched.
    skipTwoFails = false;
    const problems = await fetchLeetCodeCatalog(opts);
    expect(problems.map((p) => p.id)).toEqual(['a', 'b', 'c', 'd']);
    const allSkips = fetchImpl.mock.calls.map(
      (call) =>
        (JSON.parse(String((call[1] as RequestInit)?.body)) as { variables: { skip: number } })
          .variables.skip,
    );
    expect(allSkips.filter((skip) => skip === 0)).toHaveLength(1);
    expect(allSkips.filter((skip) => skip === 2)).toHaveLength(4);
  });
});

describe('isCatalogStale', () => {
  const now = Date.parse('2027-01-10T00:00:00.000Z');

  it('is stale when never fetched or older than the TTL', () => {
    expect(isCatalogStale(null, now)).toBe(true);
    expect(isCatalogStale('not-a-date', now)).toBe(true);
    expect(isCatalogStale('2027-01-01T00:00:00.000Z', now)).toBe(true);
  });

  it('is fresh within the 7-day TTL', () => {
    expect(isCatalogStale('2027-01-09T00:00:00.000Z', now)).toBe(false);
  });
});
