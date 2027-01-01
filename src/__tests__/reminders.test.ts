import type {
  NotificationPermissionState,
  NotificationScheduler,
} from '@/platforms/contests/notifications';
import {
  buildReminderContent,
  computeReminderTimeUtc,
  makeContestKey,
} from '@/platforms/contests/reminders';
import type { ContestItem, ContestSnapshot } from '@/platforms/contests/types';
import { createRemindersStore } from '@/store/reminders';
import { createFakeDb } from './helpers/fake-db';

const NOW_ISO = '2026-12-30T12:00:00.000Z';
const NOW_MS = Date.parse(NOW_ISO);

function makeContest(overrides: Partial<ContestItem> = {}): ContestItem {
  return {
    id: 'weekly-contest-500',
    platform: 'leetcode',
    name: 'Weekly Contest 500',
    startAtUtc: '2027-01-01T12:00:00.000Z',
    endAtUtc: '2027-01-01T13:30:00.000Z',
    durationSeconds: 5400,
    url: 'https://leetcode.com/contest/weekly-contest-500/',
    source: 'unofficial_graphql',
    fetchedAt: NOW_ISO,
    ...overrides,
  };
}

function makeFakeScheduler(initialPermission: NotificationPermissionState = 'granted') {
  let perm: NotificationPermissionState = initialPermission;
  let nextId = 1;
  const scheduled = new Map<string, { title: string; body: string; fireAtMs: number }>();

  const scheduler: NotificationScheduler & {
    _scheduled: typeof scheduled;
    setPermission: (next: NotificationPermissionState) => void;
  } = {
    _scheduled: scheduled,
    setPermission: (next) => {
      perm = next;
    },
    getPermissionStatus: jest.fn(async () => perm),
    requestPermission: jest.fn(async () => perm),
    ensureChannel: jest.fn(async () => {}),
    schedule: jest.fn(async ({ title, body, fireAtMs }) => {
      const id = `notif-${nextId++}`;
      scheduled.set(id, { title, body, fireAtMs });
      return id;
    }),
    cancel: jest.fn(async (id) => {
      scheduled.delete(id);
    }),
    listScheduledIds: jest.fn(async () => [...scheduled.keys()]),
  };

  return scheduler;
}

describe('contest reminders helpers', () => {
  it('computes UTC trigger times and rejects past, ongoing, or invalid contests', () => {
    expect(computeReminderTimeUtc('2027-01-01T12:00:00.000Z', 60, NOW_MS)).toBe(
      '2027-01-01T11:00:00.000Z',
    );
    expect(computeReminderTimeUtc('2027-01-01T12:00:00.000Z', 1440, NOW_MS)).toBe(
      '2026-12-31T12:00:00.000Z',
    );
    expect(computeReminderTimeUtc('2026-12-29T12:00:00.000Z', 15, NOW_MS)).toBeNull();
    expect(computeReminderTimeUtc('2026-12-30T12:30:00.000Z', 60, NOW_MS)).toBeNull();
    expect(computeReminderTimeUtc('bad-date', 60, NOW_MS)).toBeNull();
  });

  it('builds concise LeetCode notification copy without sensitive data', () => {
    const content = buildReminderContent(
      'leetcode',
      'Weekly Contest 500',
      60,
      'weekly-contest-500',
    );
    expect(content.title).toBe('Contest starting soon');
    expect(content.body).toBe('LeetCode: Weekly Contest 500 — starts in 1 hour.');
    expect(content.data).toEqual({
      route: '/contests',
      platform: 'leetcode',
      contestId: 'weekly-contest-500',
    });
  });
});

describe('reminders store (LeetCode-only)', () => {
  it('handles permission denied gracefully when enabling reminders', async () => {
    const db = createFakeDb();
    const scheduler = makeFakeScheduler('denied');
    const store = createRemindersStore({ scheduler, nowMs: () => NOW_MS });

    await store.getState().updateSettings(db, { enabled: true });
    expect(store.getState().settings.enabled).toBe(false);
    expect(store.getState().permission).toBe('denied');
    expect(store.getState().error).toMatch(/permission was denied/i);
  });

  it('schedules, prevents duplicates, and cancels individual reminders', async () => {
    const db = createFakeDb();
    const scheduler = makeFakeScheduler('granted');
    const store = createRemindersStore({ scheduler, nowMs: () => NOW_MS });

    await store.getState().updateSettings(db, { enabled: true, defaultLeadMinutes: 60 });
    const contest = makeContest();
    const key = makeContestKey(contest.platform, contest.id);

    expect(await store.getState().scheduleReminder(db, contest)).toBe(true);
    expect(scheduler.schedule).toHaveBeenCalledTimes(1);
    expect(store.getState().reminders[key]?.notificationId).toBe('notif-1');

    expect(await store.getState().scheduleReminder(db, contest)).toBe(true);
    expect(scheduler.schedule).toHaveBeenCalledTimes(1);

    await store.getState().cancelReminder(db, key);
    expect(scheduler.cancel).toHaveBeenCalledWith('notif-1');
    expect(store.getState().reminders[key]).toBeUndefined();
    expect(db._rows.reminders.size).toBe(0);
  });

  it('cancels reminders when master toggle turns off', async () => {
    const db = createFakeDb();
    const scheduler = makeFakeScheduler('granted');
    const store = createRemindersStore({ scheduler, nowMs: () => NOW_MS });

    await store.getState().updateSettings(db, { enabled: true });
    await store.getState().scheduleReminder(db, makeContest({ id: 'w1' }));
    await store.getState().scheduleReminder(db, makeContest({ id: 'w2' }));

    await store.getState().updateSettings(db, { enabled: false });
    expect(Object.keys(store.getState().reminders)).toHaveLength(0);
    expect(scheduler._scheduled.size).toBe(0);
  });

  it('reschedules changed contests and removes deleted ones on authoritative refresh', async () => {
    const db = createFakeDb();
    const scheduler = makeFakeScheduler('granted');
    const store = createRemindersStore({ scheduler, nowMs: () => NOW_MS });

    await store.getState().updateSettings(db, { enabled: true, defaultLeadMinutes: 60 });
    const lc1 = makeContest({ id: 'w1', name: 'Moved Weekly' });
    const lc2 = makeContest({ id: 'w2', name: 'Removed Weekly' });

    await store.getState().scheduleReminder(db, lc1);
    await store.getState().scheduleReminder(db, lc2);

    const updated: ContestSnapshot = {
      platform: 'leetcode',
      source: 'unofficial_graphql',
      fetchedAt: NOW_ISO,
      contests: [
        makeContest({
          id: 'w1',
          name: 'Moved Weekly',
          startAtUtc: '2027-01-01T14:00:00.000Z',
          endAtUtc: '2027-01-01T15:30:00.000Z',
        }),
      ],
    };

    await store.getState().reconcileWithContests(db, { leetcode: updated });

    expect(store.getState().reminders['leetcode:w1']?.notifyAtUtc).toBe('2027-01-01T13:00:00.000Z');
    expect(store.getState().reminders['leetcode:w2']).toBeUndefined();
  });

  it('reconciles persisted reminders against OS scheduled IDs and revoked permissions on hydrate', async () => {
    const db = createFakeDb();
    const scheduler = makeFakeScheduler('granted');
    const store1 = createRemindersStore({ scheduler, nowMs: () => NOW_MS });

    await store1.getState().updateSettings(db, { enabled: true });
    await store1.getState().scheduleReminder(db, makeContest({ id: 'keep' }));
    await store1.getState().scheduleReminder(db, makeContest({ id: 'lost' }));

    scheduler._scheduled.delete('notif-2');

    const store2 = createRemindersStore({ scheduler, nowMs: () => NOW_MS });
    await store2.getState().hydrate(db);
    expect(Object.keys(store2.getState().reminders)).toEqual(['leetcode:keep']);

    scheduler.setPermission('denied');
    const store3 = createRemindersStore({ scheduler, nowMs: () => NOW_MS });
    await store3.getState().hydrate(db);
    // Denied permission must NOT wipe stored reminders — they stay so
    // re-granting permission can restore them. (Only the OS-missing row was
    // cleaned up while permission was still granted.)
    expect(db._rows.reminders.size).toBe(1);
    expect(Object.keys(store3.getState().reminders)).toHaveLength(1);
  });

  it('keeps existing reminder intact if scheduling API fails', async () => {
    const db = createFakeDb();
    const scheduler = makeFakeScheduler('granted');
    const store = createRemindersStore({ scheduler, nowMs: () => NOW_MS });

    await store.getState().updateSettings(db, { enabled: true });
    await store.getState().scheduleReminder(db, makeContest());

    scheduler.schedule = jest.fn(async () => {
      throw new Error('OS scheduling quota exceeded');
    });

    const ok = await store.getState().scheduleReminder(db, makeContest(), 15);
    expect(ok).toBe(false);
    expect(store.getState().error).toMatch(/quota exceeded/i);
    expect(store.getState().reminders['leetcode:weekly-contest-500']?.leadMinutes).toBe(60);
  });

  it('removes obsolete reminders on an authoritative empty ok response', async () => {
    const db = createFakeDb();
    const scheduler = makeFakeScheduler('granted');
    const store = createRemindersStore({ scheduler, nowMs: () => NOW_MS });

    await store.getState().updateSettings(db, { enabled: true });
    await store.getState().scheduleReminder(db, makeContest({ id: 'obsolete-1' }));

    await store.getState().reconcileWithContests(
      db,
      {
        leetcode: {
          platform: 'leetcode',
          source: 'unofficial_graphql',
          fetchedAt: NOW_ISO,
          contests: [],
        },
      },
      { leetcode: 'ok' },
    );

    expect(store.getState().reminders['leetcode:obsolete-1']).toBeUndefined();
    expect(scheduler.cancel).toHaveBeenCalledTimes(1);
    expect(db._rows.reminders.size).toBe(0);
  });

  it.each(['cached', 'error', 'timeout', 'malformed', 'idle'] as const)(
    'preserves existing reminders when fetchStatus is %s (even with empty list)',
    async (status) => {
      const db = createFakeDb();
      const scheduler = makeFakeScheduler('granted');
      const store = createRemindersStore({ scheduler, nowMs: () => NOW_MS });

      await store.getState().updateSettings(db, { enabled: true });
      await store.getState().scheduleReminder(db, makeContest({ id: 'keep-me' }));

      await store.getState().reconcileWithContests(
        db,
        {
          leetcode: {
            platform: 'leetcode',
            source: 'unofficial_graphql',
            fetchedAt: NOW_ISO,
            contests: [],
          },
        },
        { leetcode: status },
      );

      expect(store.getState().reminders['leetcode:keep-me']).toBeDefined();
      expect(scheduler.cancel).not.toHaveBeenCalled();
    },
  );

  it('conservatively preserves reminders when snapshot is empty and fetchStatus is omitted', async () => {
    const db = createFakeDb();
    const scheduler = makeFakeScheduler('granted');
    const store = createRemindersStore({ scheduler, nowMs: () => NOW_MS });

    await store.getState().updateSettings(db, { enabled: true });
    await store.getState().scheduleReminder(db, makeContest({ id: 'keep-me' }));

    await store.getState().reconcileWithContests(db, {
      leetcode: {
        platform: 'leetcode',
        source: 'unofficial_graphql',
        fetchedAt: NOW_ISO,
        contests: [],
      },
    });

    expect(store.getState().reminders['leetcode:keep-me']).toBeDefined();
    expect(scheduler.cancel).not.toHaveBeenCalled();
  });
});
