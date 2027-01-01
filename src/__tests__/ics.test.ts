import { buildContestsIcs, foldIcsLine } from '@/platforms/contests/ics';
import type { ContestItem } from '@/platforms/contests/types';

function octets(line: string): number {
  return new TextEncoder().encode(line).length;
}

/** Inverse of RFC 5545 folding: rejoin continuation lines. */
function unfold(ics: string): string {
  return ics.replace(/\r\n[ \t]/g, '');
}

describe('foldIcsLine', () => {
  it('leaves lines of 75 octets or fewer untouched', () => {
    const line = 'X'.repeat(75);
    expect(foldIcsLine(line)).toBe(line);
    expect(foldIcsLine('short line')).toBe('short line');
  });

  it('folds long lines to at most 75 octets per physical line', () => {
    const folded = foldIcsLine('Y'.repeat(200)).split('\r\n');
    expect(folded.length).toBeGreaterThan(1);
    for (const part of folded) expect(octets(part)).toBeLessThanOrEqual(75);
    // Continuation lines begin with the folding space.
    for (const part of folded.slice(1)) expect(part.startsWith(' ')).toBe(true);
    expect(
      folded[0] +
        folded
          .slice(1)
          .map((part) => part.slice(1))
          .join(''),
    ).toBe('Y'.repeat(200));
  });

  it('never splits a multi-byte UTF-8 character', () => {
    const line = 'é'.repeat(60); // 2 octets each = 120 octets
    const folded = foldIcsLine(line).split('\r\n');
    for (const part of folded) expect(octets(part)).toBeLessThanOrEqual(75);
    expect(folded.join('').replace(/ /g, '')).toBe(line);
  });
});

describe('buildContestsIcs', () => {
  const contest: ContestItem = {
    id: 'weekly-contest-400',
    platform: 'leetcode',
    name: `Weekly Contest 400 — ${'a very long contest title segment '.repeat(6)}`,
    startAtUtc: '2027-01-03T07:30:00.000Z',
    endAtUtc: '2027-01-03T09:00:00.000Z',
    durationSeconds: 5400,
    url: 'https://leetcode.com/contest/weekly-contest-400/',
    source: 'official_api',
    fetchedAt: '2027-01-01T00:00:00.000Z',
  };

  it('emits every physical line within the 75-octet limit', () => {
    const ics = buildContestsIcs([contest], { nowMs: Date.parse('2027-01-01T00:00:00Z') });
    const physical = ics.split('\r\n').filter((line) => line.length > 0);
    for (const line of physical) expect(octets(line)).toBeLessThanOrEqual(75);
  });

  it('folding round-trips: unfolded output equals the unfolded original', () => {
    const ics = buildContestsIcs([contest], { nowMs: Date.parse('2027-01-01T00:00:00Z') });
    const unfolded = unfold(ics);
    expect(unfolded).toContain(`SUMMARY:${contest.name}`);
    expect(unfolded).toContain('DTSTART:20270103T073000Z');
    expect(unfolded).toContain('DTEND:20270103T090000Z');
  });

  it('skips malformed contests', () => {
    const broken: ContestItem = { ...contest, id: 'broken', startAtUtc: 'not-a-date' };
    const ics = buildContestsIcs([broken], { nowMs: 0 });
    expect(ics).not.toContain('BEGIN:VEVENT');
  });
});
