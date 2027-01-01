import { toLocalDateKey } from '@/analytics/engine';
import { loadFocusAttemptsByTitle, saveFocusSession, type FocusLap } from '@/db/focus';
import { loadProblemNote, problemKey, saveProblemNote } from '@/db/notes';
import { buildContestsIcs } from '@/platforms/contests/ics';
import type { ContestItem } from '@/platforms/contests/types';
import { normalizeContestHistory } from '@/platforms/leetcode/normalize';
import { createFakeDb } from './helpers/fake-db';

describe('Problem notes & attempt history', () => {
  it('normalizes problem keys and isolates notes per user', async () => {
    const db = createFakeDb();
    expect(problemKey('  Two   Sum ')).toBe('two sum');

    await saveProblemNote(db, 'user-1', 'Two Sum', '  Use a hash map.  ');
    await saveProblemNote(db, 'user-2', 'Two Sum', 'Other note');

    expect((await loadProblemNote(db, 'user-1', ' two  sum '))?.note).toBe('  Use a hash map.');
    expect((await loadProblemNote(db, 'user-2', 'Two Sum'))?.note).toBe('Other note');

    await saveProblemNote(db, 'user-1', 'Two Sum', '   ');
    expect(await loadProblemNote(db, 'user-1', 'Two Sum')).toBeNull();
    expect((await loadProblemNote(db, 'user-2', 'Two Sum'))?.note).toBe('Other note');
  });

  it('saves laps and returns case-insensitive attempts for a problem', async () => {
    const db = createFakeDb();
    const laps: FocusLap[] = [
      { atSeconds: 120, label: 'WA' },
      { atSeconds: 300, label: 'Hint' },
    ];
    await saveFocusSession(db, 'user-1', {
      title: 'Two Sum',
      targetMinutes: 25,
      elapsedSeconds: 900,
      attempts: 2,
      outcome: 'partial',
      laps,
    });
    await saveFocusSession(db, 'user-1', {
      title: 'Other Problem',
      targetMinutes: 25,
      elapsedSeconds: 300,
      attempts: 0,
      outcome: 'solved',
    });

    const attempts = await loadFocusAttemptsByTitle(db, 'user-1', ' two sum ');
    expect(attempts).toHaveLength(1);
    expect(attempts[0]).toMatchObject({
      title: 'Two Sum',
      outcome: 'partial',
      elapsedSeconds: 900,
      laps,
    });
    expect(await loadFocusAttemptsByTitle(db, 'user-2', 'Two Sum')).toEqual([]);
  });

  it('builds a valid UTC calendar feed for contests', () => {
    const contests: ContestItem[] = [
      {
        id: 'weekly-contest-500',
        platform: 'leetcode',
        name: 'Weekly Contest 500',
        startAtUtc: '2026-12-31T12:00:00.000Z',
        endAtUtc: '2026-12-31T13:30:00.000Z',
        durationSeconds: 5400,
        url: 'https://leetcode.com/contest/weekly-contest-500/',
        source: 'unofficial_graphql',
        fetchedAt: '2026-12-30T12:00:00.000Z',
      },
      {
        id: 'bad-row',
        platform: 'leetcode',
        name: 'Bad Row',
        startAtUtc: 'not-a-date',
        endAtUtc: 'not-a-date',
        durationSeconds: 0,
        url: null,
        source: 'unofficial_graphql',
        fetchedAt: '2026-12-30T12:00:00.000Z',
      },
    ];

    const ics = buildContestsIcs(contests, {
      nowMs: Date.parse('2026-12-30T12:00:00.000Z'),
    });
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('END:VCALENDAR');
    expect(ics).toContain('UID:weekly-contest-500@codeclimb.app');
    expect(ics).toContain('DTSTART:20261231T120000Z');
    expect(ics).toContain('DTEND:20261231T133000Z');
    expect(ics).toContain('SUMMARY:Weekly Contest 500');
    expect(ics).toContain('URL:https://leetcode.com/contest/weekly-contest-500/');
    expect(ics).not.toContain('Bad Row');
    expect(ics.split('\r\n').length).toBeGreaterThan(10);
  });

  it('normalizes attended contest history oldest-first and ignores unattended entries', () => {
    const history = normalizeContestHistory([
      {
        attended: true,
        rating: 1600.4,
        ranking: 300,
        problemsSolved: 2,
        totalProblems: 4,
        finishTimeInSeconds: 3600,
        contest: { title: 'Weekly 2', titleSlug: 'weekly-2', startTime: 1700000000 },
      },
      {
        attended: false,
        rating: 1500,
        contest: { title: 'Skipped', titleSlug: 'skipped', startTime: 1600000000 },
      },
      {
        attended: true,
        rating: 1500.6,
        ranking: 500,
        problemsSolved: 1,
        totalProblems: 4,
        finishTimeInSeconds: 3000,
        contest: { title: 'Weekly 1', titleSlug: 'weekly-1', startTime: 1690000000 },
      },
      {
        attended: true,
        rating: 'bad' as unknown as number,
        contest: { title: 'Broken', titleSlug: 'broken', startTime: 1680000000 },
      },
    ]);

    expect(history.map((entry) => entry.contestSlug)).toEqual(['weekly-1', 'weekly-2']);
    expect(history[0]).toMatchObject({ rating: 1501, ranking: 500 });
    expect(history[1]).toMatchObject({ rating: 1600, ranking: 300, problemsSolved: 2 });
    expect(toLocalDateKey(Date.parse(history[1].startAtUtc))).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
