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
    id: '2306',
    platform: 'codeforces',
    name: 'Hello 2027',
    startAtUtc: '2027-01-01T12:00:00.000Z',
    endAtUtc: '2027-01-01T14:00:00.000Z',
    durationSeconds: 7200,
    url: 'https://codeforces.com/contest/2306',
    source: 'official_api',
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
    // Past contest
    expect(computeReminderTimeUtc('2026-12-29T12:00:00.000Z', 15, NOW_MS)).toBeNull();
    // Contest starts in 30m, so 1h reminder is in the past
    expect(computeReminderTimeUtc('2026-12-30T12:30:00.000Z', 60, NOW_MS)).toBeNull();
    // Invalid timestamp
    expect(computeReminderTimeUtc('bad-date', 60, NOW_MS)).toBeNull();
  });

  it('builds concise notification copy without sensitive data', () => {
    const content = buildReminderContent('codeforces', 'Hello 2027', 60, '2306');
    expect(content.title).toBe('Contest starting soon');
    expect(content.body).toBe('Codeforces: Hello 2027 — starts in 1 hour.');
    expect(content.data).toEqual({ route: '/contests', platform: 'codeforces', contestId: '2306' });
  });
});

describe('reminders store', () => {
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

    // Duplicate call for same start time & lead does not create a second notification.
    expect(await store.getState().scheduleReminder(db, contest)).toBe(true);
    expect(scheduler.schedule).toHaveBeenCalledTimes(1);

    // Individual cancel removes both OS notification and DB record.
    await store.getState().cancelReminder(db, key);
    expect(scheduler.cancel).toHaveBeenCalledWith('notif-1');
    expect(store.getState().reminders[key]).toBeUndefined();
    expect(db._rows.reminders.size).toBe(0);
  });

  it('cancels reminders when master toggle turns off or platform is disabled', async () => {
    const db = createFakeDb();
    const scheduler = makeFakeScheduler('granted');
    const store = createRemindersStore({ scheduler, nowMs: () => NOW_MS });

    await store.getState().updateSettings(db, { enabled: true });
    await store.getState().scheduleReminder(db, makeContest({ id: '1', platform: 'codeforces' }));
    await store.getState().scheduleReminder(db, makeContest({ id: '2', platform: 'leetcode' }));

    await store.getState().updateSettings(db, { platforms: { codeforces: false } });
    expect(Object.keys(store.getState().reminders)).toEqual(['leetcode:2']);

    await store.getState().updateSettings(db, { enabled: false });
    expect(Object.keys(store.getState().reminders)).toHaveLength(0);
    expect(scheduler._scheduled.size).toBe(0);
  });

  it('reschedules changed contests, removes deleted ones, and preserves unaffected reminders', async () => {
    const db = createFakeDb();
    const scheduler = makeFakeScheduler('granted');
    const store = createRemindersStore({ scheduler, nowMs: () => NOW_MS });

    await store.getState().updateSettings(db, { enabled: true, defaultLeadMinutes: 60 });
    const cf1 = makeContest({ id: '1', platform: 'codeforces', name: 'Moved Round' });
    const cf2 = makeContest({ id: '2', platform: 'codeforces', name: 'Removed Round' });
    const lc1 = makeContest({ id: 'w1', platform: 'leetcode', name: 'Weekly 400' });

    await store.getState().scheduleReminder(db, cf1);
    await store.getState().scheduleReminder(db, cf2);
    await store.getState().scheduleReminder(db, lc1);

    const updatedCf: ContestSnapshot = {
      platform: 'codeforces',
      source: 'official_api',
      fetchedAt: NOW_ISO,
      contests: [
        // Start time shifted 2 hours later
        makeContest({
          id: '1',
          platform: 'codeforces',
          name: 'Moved Round',
          startAtUtc: '2027-01-01T14:00:00.000Z',
          endAtUtc: '2027-01-01T16:00:00.000Z',
        }),
      ],
    };

    // Only codeforces refreshed — leetcode reminder must remain untouched.
    await store.getState().reconcileWithContests(db, { codeforces: updatedCf });

    expect(store.getState().reminders['codeforces:1']?.notifyAtUtc).toBe(
      '2027-01-01T13:00:00.000Z',
    );
    expect(store.getState().reminders['codeforces:2']).toBeUndefined();
    expect(store.getState().reminders['leetcode:w1']).toBeDefined();
  });

  it('reconciles persisted reminders against OS scheduled IDs and revoked permissions on hydrate', async () => {
    const db = createFakeDb();
    const scheduler = makeFakeScheduler('granted');
    const store1 = createRemindersStore({ scheduler, nowMs: () => NOW_MS });

    await store1.getState().updateSettings(db, { enabled: true });
    await store1.getState().scheduleReminder(db, makeContest({ id: 'keep' }));
    await store1.getState().scheduleReminder(db, makeContest({ id: 'lost' }));

    // Simulate OS dropping 'notif-2' across restart.
    scheduler._scheduled.delete('notif-2');

    const store2 = createRemindersStore({ scheduler, nowMs: () => NOW_MS });
    await store2.getState().hydrate(db);
    expect(Object.keys(store2.getState().reminders)).toEqual(['codeforces:keep']);

    // Simulate permission revoked in system settings.
    scheduler.setPermission('denied');
    const store3 = createRemindersStore({ scheduler, nowMs: () => NOW_MS });
    await store3.getState().hydrate(db);
    expect(Object.keys(store3.getState().reminders)).toHaveLength(0);
    expect(db._rows.reminders.size).toBe(0);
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
    // Original 60m reminder remains intact.
    expect(store.getState().reminders['codeforces:2306']?.leadMinutes).toBe(60);
  });

  it('does not wipe scheduled reminders when a refreshed snapshot is empty', async () => {
    const db = createFakeDb();
    const scheduler = makeFakeScheduler('granted');
    const store = createRemindersStore({ scheduler, nowMs: () => NOW_MS });

    await store.getState().updateSettings(db, { enabled: true });
    await store.getState().scheduleReminder(db, makeContest({ id: 'keep-me' }));

    await store.getState().reconcileWithContests(db, {
      codeforces: {
        platform: 'codeforces',
        source: 'official_api',
        fetchedAt: NOW_ISO,
        contests: [],
      },
    });

    expect(store.getState().reminders['codeforces:keep-me']).toBeDefined();
    expect(scheduler.cancel).not.toHaveBeenCalled();
  });
});
