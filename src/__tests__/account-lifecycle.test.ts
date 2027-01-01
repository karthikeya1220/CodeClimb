import { loadProgressSnapshots, recordProgressSnapshot } from '@/analytics/snapshots';
import { deleteLocalUserData } from '@/db/account';
import { addChecklistTask, loadChecklistForDate } from '@/db/checklist';
import { loadUserDataExport } from '@/db/export';
import { saveFocusSession, loadRecentFocusSessions } from '@/db/focus';
import { togglePreflightItem, loadPreflightState } from '@/db/preflight';
import { loadUpsolveItems, addUpsolveItem, dismissRec, loadDismissedRecs } from '@/db/upsolve';
import { recordSolvedProblems, loadSolvedProblemSlugs } from '@/db/catalog';
import { createAuthStore } from '@/store/auth';
import { createFakeDb } from './helpers/fake-db';
import { createFakeRemote } from './helpers/fake-remote';

const NOW = Date.parse('2026-12-31T10:00:00.000Z');

describe('account lifecycle — auth store actions', () => {
  it('changes the password and reports a wrong current password', async () => {
    const remote = createFakeRemote({ user: { id: 'user-1', email: 'a@example.com' } });
    const store = createAuthStore(remote);
    await store.getState().restoreSession();

    expect(await store.getState().changePassword('password123', 'newpassword123')).toBe(true);
    expect(remote._calls.changePassword).toBe(1);
    expect(store.getState().error).toBeNull();
    expect(store.getState().busy).toBe(false);

    expect(await store.getState().changePassword('wrong-password', 'newpassword123')).toBe(false);
    expect(store.getState().error).toBe('Current password is wrong.');
    expect(store.getState().busy).toBe(false);
  });

  it('changes the email and surfaces network failures as friendly copy', async () => {
    const remote = createFakeRemote({ user: { id: 'user-1', email: 'a@example.com' } });
    const store = createAuthStore(remote);
    await store.getState().restoreSession();

    expect(await store.getState().changeEmail('password123', 'new@example.com')).toBe(true);
    expect(remote._calls.changeEmail).toBe(1);

    remote.offline = true;
    expect(await store.getState().changeEmail('password123', 'new@example.com')).toBe(false);
    expect(store.getState().error).toMatch(/could not reach the server/i);
  });

  it('deletes the account only after the password is confirmed', async () => {
    const remote = createFakeRemote({ user: { id: 'user-1', email: 'a@example.com' } });
    const store = createAuthStore(remote);
    await store.getState().restoreSession();

    expect(await store.getState().deleteUserAccount('wrong-password')).toBe(false);
    expect(store.getState().status).toBe('authenticated');
    expect(store.getState().error).toBe('Current password is wrong.');

    expect(await store.getState().deleteUserAccount('password123')).toBe(true);
    expect(remote._calls.deleteUserAccount).toBe(2);
    expect(store.getState().status).toBe('unauthenticated');
    expect(store.getState().user).toBeNull();
    expect(store.getState().error).toBeNull();
  });

  it('keeps the session when account deletion fails offline', async () => {
    const remote = createFakeRemote({ user: { id: 'user-1', email: 'a@example.com' } });
    const store = createAuthStore(remote);
    await store.getState().restoreSession();
    remote.offline = true;

    expect(await store.getState().deleteUserAccount('password123')).toBe(false);
    expect(store.getState().status).toBe('authenticated');
    expect(store.getState().user).toEqual({ id: 'user-1', email: 'a@example.com' });
  });
});

describe('account lifecycle — full local data export', () => {
  it('includes local-only data (SM-2, checklist, focus, dismissals) for one user only', async () => {
    const db = createFakeDb();
    await addUpsolveItem(
      db,
      'user-1',
      { title: 'Two Sum', difficulty: 'easy', note: 'hash map', dueInDays: 2 },
      NOW,
    );
    await addUpsolveItem(db, 'user-2', { title: 'Other user item', difficulty: 'hard' }, NOW);
    await addChecklistTask(db, 'user-1', '2026-12-31', 'Warm-up problem');
    await saveFocusSession(db, 'user-1', {
      title: 'Focus',
      targetMinutes: 25,
      elapsedSeconds: 1500,
      attempts: 1,
      outcome: 'solved',
    });
    await dismissRec(db, 'user-1', 'rec-a');
    await dismissRec(db, 'user-2', 'rec-b');
    await togglePreflightItem(db, 'user-1', 'weekly-1', 'warmup', true);
    await recordSolvedProblems(db, 'user-1', [
      { titleSlug: 'two-sum', title: 'Two Sum', submittedAt: '2026-12-30T10:00:00.000Z' },
    ]);
    await recordProgressSnapshot(
      db,
      'user-1',
      'leetcode',
      { totalSolved: 120, rating: 1800, contests: 3 },
      NOW,
    );

    const payload = await loadUserDataExport(db, 'user-1', NOW);

    expect(payload.exportedAt).toBe(new Date(NOW).toISOString());
    expect(payload.schemaVersion).toBe(1);
    expect(payload.reviewQueue).toHaveLength(1);
    expect(payload.reviewQueue[0]).toMatchObject({
      title: 'Two Sum',
      note: 'hash map',
      easeFactor: 2.5,
      intervalDays: 1,
      repetitions: 0,
    });
    expect(payload.dailyChecklist).toEqual([
      expect.objectContaining({ dateKey: '2026-12-31', title: 'Warm-up problem', done: false }),
    ]);
    expect(payload.focusSessions).toHaveLength(1);
    expect(payload.focusSessions[0]).toMatchObject({ title: 'Focus', outcome: 'solved' });
    expect(payload.dismissedRecommendations).toEqual(['rec-a']);
    expect(payload.contestPreflight).toEqual([{ contestId: 'weekly-1', itemKey: 'warmup' }]);
    expect(payload.solvedProblems).toEqual([
      { slug: 'two-sum', title: 'Two Sum', solvedAt: '2026-12-30T10:00:00.000Z' },
    ]);
    expect(payload.progressSnapshots).toHaveLength(1);
    expect(payload.progressSnapshots[0].payload.totalSolved).toBe(120);
  });
});

describe('account lifecycle — local wipe after deletion', () => {
  it('removes all local rows for the deleted user and keeps another user intact', async () => {
    const db = createFakeDb();
    await addUpsolveItem(db, 'user-1', { title: 'Mine', difficulty: 'easy' }, NOW);
    await addUpsolveItem(db, 'user-2', { title: 'Theirs', difficulty: 'hard' }, NOW);
    await addChecklistTask(db, 'user-1', '2026-12-31', 'Task');
    await saveFocusSession(db, 'user-1', {
      title: 'Focus',
      targetMinutes: 25,
      elapsedSeconds: 1500,
      attempts: 1,
      outcome: 'solved',
    });
    await dismissRec(db, 'user-1', 'rec-a');
    await dismissRec(db, 'user-2', 'rec-b');
    await togglePreflightItem(db, 'user-1', 'weekly-1', 'warmup', true);
    await recordSolvedProblems(db, 'user-1', [
      { titleSlug: 'two-sum', title: 'Two Sum', submittedAt: '2026-12-30T10:00:00.000Z' },
    ]);
    await recordProgressSnapshot(
      db,
      'user-1',
      'leetcode',
      { totalSolved: 10, rating: null, contests: null },
      NOW,
    );

    await deleteLocalUserData(db, 'user-1');

    expect(await loadUpsolveItems(db, 'user-1')).toEqual([]);
    expect(await loadChecklistForDate(db, 'user-1', '2026-12-31')).toEqual([]);
    expect(await loadRecentFocusSessions(db, 'user-1', 50)).toEqual([]);
    expect(await loadDismissedRecs(db, 'user-1')).toEqual([]);
    expect(await loadSolvedProblemSlugs(db, 'user-1')).toEqual([]);
    expect(await loadProgressSnapshots(db, 'user-1')).toEqual([]);
    expect(await loadPreflightState(db, 'user-1', 'weekly-1')).toEqual(new Set());

    expect(await loadUpsolveItems(db, 'user-2')).toHaveLength(1);
    expect(await loadDismissedRecs(db, 'user-2')).toEqual(['rec-b']);
  });
});
