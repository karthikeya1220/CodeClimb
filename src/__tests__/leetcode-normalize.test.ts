import {
  buildLeetCodeSnapshot,
  normalizeDifficultyCounts,
  normalizeLeetCodeUsername,
  normalizeRecentAccepted,
} from '@/platforms/leetcode/normalize';

describe('leetcode normalization', () => {
  it('normalizes usernames consistently', () => {
    expect(normalizeLeetCodeUsername('  Lee215 ')).toBe('lee215');
  });

  it('normalizes difficulty counts and falls back to sum when All is omitted', () => {
    expect(
      normalizeDifficultyCounts([
        { difficulty: 'All', count: 10 },
        { difficulty: 'Easy', count: 4 },
        { difficulty: 'Medium', count: 5 },
        { difficulty: 'Hard', count: 1 },
      ]),
    ).toEqual({ total: 10, easy: 4, medium: 5, hard: 1 });

    expect(
      normalizeDifficultyCounts([
        { difficulty: 'Easy', count: 2 },
        { difficulty: 'Medium', count: 3 },
      ]),
    ).toEqual({ total: 5, easy: 2, medium: 3, hard: 0 });
  });

  it('drops malformed recent submission rows safely', () => {
    const parsed = normalizeRecentAccepted([
      { id: '1', title: 'Valid', titleSlug: 'valid', timestamp: '1700000000' },
      { id: '2', title: '', titleSlug: 'missing-title', timestamp: '1700000000' },
      { id: '3', title: 'Bad time', titleSlug: 'bad-time', timestamp: 'not-a-number' },
    ]);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].title).toBe('Valid');
  });

  it('builds snapshot with profileFetchedAt (never verifiedAt) and handles missing contest stats', () => {
    const snapshot = buildLeetCodeSnapshot({
      usernameKey: 'newbie',
      raw: {
        matchedUser: {
          username: 'Newbie',
          profile: { ranking: null },
          submitStatsGlobal: { acSubmissionNum: [] },
        },
        userContestRanking: null,
        recentAcSubmissionList: null,
      },
      nowIso: '2026-12-30T12:00:00.000Z',
    });

    expect(snapshot.username).toBe('Newbie');
    expect(snapshot.profileRanking).toBeNull();
    expect(snapshot.contest).toEqual({
      rating: null,
      globalRanking: null,
      attendedContestsCount: null,
    });
    expect(snapshot.solved).toEqual({ total: 0, easy: 0, medium: 0, hard: 0 });
    expect(snapshot.recentAccepted).toEqual([]);
    expect(snapshot.profileFetchedAt).toBe('2026-12-30T12:00:00.000Z');
    expect('verifiedAt' in snapshot).toBe(false);
  });
});
