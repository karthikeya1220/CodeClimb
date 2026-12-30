import {
  buildManualCodeChefSnapshot,
  normalizeCodeChefUsername,
  validateCodeChefManualStats,
} from '@/platforms/codechef/normalize';

describe('codechef normalization', () => {
  it('normalizes usernames consistently', () => {
    expect(normalizeCodeChefUsername('  Gennady.Korotkevich ')).toBe('gennady.korotkevich');
  });

  it('validates manual stats bounds and allows omitted optional fields', () => {
    expect(validateCodeChefManualStats({ rating: 1850, stars: 4, totalSolved: 210 })).toEqual({
      ok: true,
      value: {
        rating: 1850,
        highestRating: null,
        stars: 4,
        globalRank: null,
        countryRank: null,
        totalSolved: 210,
      },
    });

    expect(validateCodeChefManualStats({ stars: 9 })).toMatchObject({ ok: false });
    expect(validateCodeChefManualStats({ rating: -10 })).toMatchObject({ ok: false });
    expect(validateCodeChefManualStats({ totalSolved: 12.5 })).toMatchObject({ ok: false });
  });

  it('builds manual snapshot with source=manual and ownershipVerified=false', () => {
    const snapshot = buildManualCodeChefSnapshot({
      username: 'Alice_CC',
      stats: { rating: 1700, highestRating: 1750, stars: 3, globalRank: 5400, countryRank: 3100 },
      nowIso: '2026-12-30T12:00:00.000Z',
    });

    expect(snapshot).toEqual({
      usernameKey: 'alice_cc',
      username: 'Alice_CC',
      source: 'manual',
      rating: 1700,
      highestRating: 1750,
      stars: 3,
      globalRank: 5400,
      countryRank: 3100,
      totalSolved: null,
      ownershipVerified: false,
      lastUpdatedAt: '2026-12-30T12:00:00.000Z',
    });
  });
});
