import {
  classifyContestPhase,
  deduplicateContests,
  formatCountdown,
  formatDuration,
  isSafeContestUrl,
  sortContestsForPhase,
  trimContestHistory,
} from '@/platforms/contests/normalize';
import type { ContestItem } from '@/platforms/contests/types';

function makeContest(overrides: Partial<ContestItem>): ContestItem {
  return {
    id: '1',
    platform: 'codeforces',
    name: 'Test Contest',
    startAtUtc: '2027-01-01T12:00:00.000Z',
    endAtUtc: '2027-01-01T14:00:00.000Z',
    durationSeconds: 7200,
    url: 'https://codeforces.com/contest/1',
    source: 'official_api',
    fetchedAt: '2026-12-30T10:00:00.000Z',
    ...overrides,
  };
}

describe('contests normalization', () => {
  it('validates contest URLs against HTTPS and platform hosts', () => {
    expect(isSafeContestUrl('codeforces', 'https://codeforces.com/contest/2306')).toBe(true);
    expect(isSafeContestUrl('codeforces', 'http://codeforces.com/contest/2306')).toBe(false);
    expect(isSafeContestUrl('codeforces', 'https://evil.example/contest/2306')).toBe(false);
    expect(isSafeContestUrl('leetcode', 'https://leetcode.com/contest/biweekly-contest-199/')).toBe(
      true,
    );
    expect(isSafeContestUrl('codechef', 'https://www.codechef.com/START272')).toBe(true);
  });

  it('classifies upcoming, ongoing, past, and invalid timestamps accurately', () => {
    const start = '2027-01-01T12:00:00.000Z';
    const end = '2027-01-01T14:00:00.000Z';
    expect(classifyContestPhase(start, end, Date.parse('2027-01-01T11:59:59.000Z'))).toBe(
      'upcoming',
    );
    expect(classifyContestPhase(start, end, Date.parse('2027-01-01T12:00:00.000Z'))).toBe(
      'ongoing',
    );
    expect(classifyContestPhase(start, end, Date.parse('2027-01-01T14:00:00.000Z'))).toBe('past');
    expect(classifyContestPhase('bad-date', end, Date.now())).toBeNull();
    expect(classifyContestPhase(end, start, Date.now())).toBeNull();
  });

  it('formats countdowns without negative values and formats durations', () => {
    const now = Date.parse('2027-01-01T12:00:00.000Z');
    expect(formatCountdown(now - 5000, now)).toBe('0m 0s');
    expect(formatCountdown(now + 90_000, now)).toBe('1m 30s');
    expect(formatCountdown(now + 3_665_000, now)).toBe('1h 1m 5s');
    expect(formatCountdown(now + 2 * 86_400_000 + 3_600_000, now)).toBe('2d 1h 0m');
    expect(formatCountdown(Number.NaN, now)).toBeNull();

    expect(formatDuration(7200)).toBe('2h 00m');
    expect(formatDuration(5400)).toBe('1h 30m');
    expect(formatDuration(2700)).toBe('45m');
    expect(formatDuration(0)).toBe('—');
  });

  it('deduplicates by platform+id, sorts properly, and caps past history', () => {
    const older = makeContest({ id: '1', fetchedAt: '2026-12-30T08:00:00.000Z' });
    const newer = makeContest({
      id: '1',
      name: 'Updated Name',
      fetchedAt: '2026-12-30T10:00:00.000Z',
    });
    const deduped = deduplicateContests([older, newer]);
    expect(deduped).toHaveLength(1);
    expect(deduped[0].name).toBe('Updated Name');

    const a = makeContest({ id: 'a', startAtUtc: '2027-01-02T00:00:00.000Z' });
    const b = makeContest({ id: 'b', startAtUtc: '2027-01-01T00:00:00.000Z' });
    expect(sortContestsForPhase([a, b], 'upcoming').map((c) => c.id)).toEqual(['b', 'a']);
    expect(sortContestsForPhase([a, b], 'past').map((c) => c.id)).toEqual(['a', 'b']);

    const pastItems = Array.from({ length: 5 }, (_, i) =>
      makeContest({
        id: `p${i}`,
        startAtUtc: `2026-12-0${i + 1}T10:00:00.000Z`,
        endAtUtc: `2026-12-0${i + 1}T12:00:00.000Z`,
      }),
    );
    const trimmed = trimContestHistory(pastItems, Date.parse('2026-12-30T12:00:00.000Z'), 2);
    expect(trimmed.map((c) => c.id)).toEqual(['p4', 'p3']);
  });
});
