import {
  buildCodeforcesSnapshot,
  deduplicateSolvedProblems,
  normalizeSubmissions,
  stableProblemId,
} from '@/platforms/codeforces/normalize';

describe('codeforces normalization', () => {
  it('builds stable problem IDs for contest and problemset entries', () => {
    expect(stableProblemId({ contestId: 1900, index: 'A', name: 'Cover in Water' })).toBe('1900-A');
    expect(stableProblemId({ problemsetName: 'acmsguru', index: '100', name: 'A+B' })).toBe(
      'acmsguru-100',
    );
  });

  it('deduplicates repeated accepted submissions and separates counts accurately', () => {
    const rawSubmissions = [
      {
        id: 1,
        creationTimeSeconds: 1_700_000_100,
        programmingLanguage: 'C++20',
        verdict: 'WRONG_ANSWER',
        problem: { contestId: 1900, index: 'A', name: 'Cover in Water', rating: 800, tags: ['dp'] },
      },
      {
        id: 2,
        creationTimeSeconds: 1_700_000_200,
        programmingLanguage: 'C++20',
        verdict: 'OK',
        problem: { contestId: 1900, index: 'A', name: 'Cover in Water', rating: 800, tags: ['dp'] },
      },
      {
        id: 3,
        creationTimeSeconds: 1_700_000_300,
        programmingLanguage: 'Python 3',
        verdict: 'OK',
        problem: { contestId: 1900, index: 'A', name: 'Cover in Water', rating: 800, tags: ['dp'] },
      },
      {
        id: 4,
        creationTimeSeconds: 1_700_000_400,
        programmingLanguage: 'C++20',
        verdict: 'OK',
        problem: { contestId: 1900, index: 'B', name: 'Laura', tags: ['greedy'] },
      },
    ];

    const normalized = normalizeSubmissions(rawSubmissions);
    const solved = deduplicateSolvedProblems(normalized);
    expect(solved).toHaveLength(2);
    // Most recent accepted submission for 1900-A is id 3 (Python 3).
    expect(solved.find((s) => s.problemId === '1900-A')?.submissionId).toBe(3);

    const snapshot = buildCodeforcesSnapshot({
      handleKey: 'alice',
      rawUser: { handle: 'Alice', rating: 1450, maxRating: 1500, rank: 'specialist' },
      rawRatings: [
        {
          contestId: 1900,
          contestName: 'Codeforces Round 911',
          handle: 'Alice',
          rank: 1200,
          ratingUpdateTimeSeconds: 1_700_000_500,
          oldRating: 1400,
          newRating: 1450,
        },
      ],
      rawSubmissions,
      fetchedCountLimit: 1000,
      nowIso: '2026-12-30T12:00:00.000Z',
    });

    expect(snapshot.stats).toEqual({
      currentRating: 1450,
      maxRating: 1500,
      currentRank: 'specialist',
      maxRank: null,
      ratedContests: 1,
      totalSubmissions: 4,
      acceptedSubmissions: 3,
      failedAttempts: 1,
      uniqueSolvedCount: 2,
      submissionsTruncated: false,
    });
  });

  it('handles users without rating history or submissions', () => {
    const snapshot = buildCodeforcesSnapshot({
      handleKey: 'newbie',
      rawUser: { handle: 'newbie' },
      rawRatings: [],
      rawSubmissions: [],
      fetchedCountLimit: 100,
      nowIso: '2026-12-30T12:00:00.000Z',
    });

    expect(snapshot.stats).toEqual({
      currentRating: null,
      maxRating: null,
      currentRank: null,
      maxRank: null,
      ratedContests: 0,
      totalSubmissions: 0,
      acceptedSubmissions: 0,
      failedAttempts: 0,
      uniqueSolvedCount: 0,
      submissionsTruncated: false,
    });
  });

  it('marks submissionsTruncated when raw length hits the fetch limit', () => {
    const rawSubmissions = [
      {
        id: 1,
        creationTimeSeconds: 1_700_000_100,
        programmingLanguage: 'C++20',
        verdict: 'OK',
        problem: { contestId: 1, index: 'A', name: 'Theatre Square' },
      },
      {
        id: 2,
        creationTimeSeconds: 1_700_000_200,
        programmingLanguage: 'C++20',
        verdict: 'OK',
        problem: { contestId: 4, index: 'A', name: 'Watermelon' },
      },
    ];

    const snapshot = buildCodeforcesSnapshot({
      handleKey: 'busy',
      rawUser: { handle: 'busy', rating: 1200 },
      rawRatings: [],
      rawSubmissions,
      fetchedCountLimit: 2,
    });

    expect(snapshot.stats.submissionsTruncated).toBe(true);
  });
});
