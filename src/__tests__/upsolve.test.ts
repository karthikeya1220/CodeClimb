import {
  addUpsolveItem,
  clearDismissedRecs,
  deleteUpsolveItem,
  dismissRec,
  loadDismissedRecs,
  loadUpsolveItems,
  reviewUpsolveItem,
  snoozeUpsolveItem,
  toggleUpsolveDone,
} from '@/db/upsolve';
import { toLocalDateKey } from '@/analytics/engine';
import { createFakeDb } from './helpers/fake-db';

describe('upsolve queue & dismissed recommendations (SQLite v11)', () => {
  it('adds, toggles, deletes, and isolates upsolve items per user', async () => {
    const db = createFakeDb();
    const now = Date.parse('2026-12-31T10:00:00.000Z');

    const item = await addUpsolveItem(
      db,
      'user-1',
      { title: 'Trapping Rain Water', difficulty: 'hard', note: 'Two pointers', dueInDays: 3 },
      now,
    );
    await addUpsolveItem(db, 'user-2', { title: 'Other', difficulty: 'easy' }, now);

    const list1 = await loadUpsolveItems(db, 'user-1');
    expect(list1).toHaveLength(1);
    expect(list1[0]).toMatchObject({
      title: 'Trapping Rain Water',
      difficulty: 'hard',
      note: 'Two pointers',
      done: false,
    });

    await toggleUpsolveDone(db, 'user-1', item.id, true);
    expect((await loadUpsolveItems(db, 'user-1'))[0].done).toBe(true);

    await deleteUpsolveItem(db, 'user-2', item.id);
    expect(await loadUpsolveItems(db, 'user-1')).toHaveLength(1);

    await deleteUpsolveItem(db, 'user-1', item.id);
    expect(await loadUpsolveItems(db, 'user-1')).toHaveLength(0);
  });

  it('persists and clears dismissed recommendations per user', async () => {
    const db = createFakeDb();
    await dismissRec(db, 'user-1', 'lc-prog-medium');
    await dismissRec(db, 'user-2', 'other-rec');

    expect(await loadDismissedRecs(db, 'user-1')).toEqual(['lc-prog-medium']);
    await clearDismissedRecs(db, 'user-1');
    expect(await loadDismissedRecs(db, 'user-1')).toEqual([]);
    expect(await loadDismissedRecs(db, 'user-2')).toEqual(['other-rec']);
  });
});

describe('SM-2 review queue — one counter, topic decks, paid snooze', () => {
  it('stores an optional topic and uses repetitions as the only counter', async () => {
    const db = createFakeDb();
    const now = new Date(2026, 11, 31, 12, 0, 0).getTime();
    const created = await addUpsolveItem(
      db,
      'user-1',
      { title: 'Number of Islands', difficulty: 'medium', topic: '  Graphs  ' },
      now,
    );
    expect(created.topic).toBe('Graphs');
    expect(created.repetitions).toBe(0);

    const first = await reviewUpsolveItem(db, 'user-1', created, 4, now);
    expect(first.repetitions).toBe(1);
    const second = await reviewUpsolveItem(db, 'user-1', first, 4, now);
    expect(second.repetitions).toBe(2);
    expect(second.intervalDays).toBe(6);

    const [loaded] = await loadUpsolveItems(db, 'user-1');
    expect(loaded).toMatchObject({ topic: 'Graphs', repetitions: 2, intervalDays: 6 });
  });

  it('snoozing is not free: it lowers ease and resets the repetition streak', async () => {
    const db = createFakeDb();
    const now = new Date(2026, 11, 31, 12, 0, 0).getTime();
    let item = await addUpsolveItem(
      db,
      'user-1',
      { title: 'LRU Cache', difficulty: 'medium' },
      now,
    );
    item = await reviewUpsolveItem(db, 'user-1', item, 4, now);
    item = await reviewUpsolveItem(db, 'user-1', item, 4, now);
    expect(item.repetitions).toBe(2);
    expect(item.easeFactor).toBe(2.5);

    const snoozed = await snoozeUpsolveItem(db, 'user-1', item, 3, now);
    expect(snoozed.repetitions).toBe(0);
    expect(snoozed.easeFactor).toBeCloseTo(2.18, 2);
    expect(snoozed.intervalDays).toBe(3);
    expect(snoozed.dueDate).toBe(toLocalDateKey(now + 3 * 86_400_000));
    expect(snoozed.lastReviewedAt).toBe(new Date(now).toISOString());

    const [loaded] = await loadUpsolveItems(db, 'user-1');
    expect(loaded).toMatchObject({
      repetitions: 0,
      intervalDays: 3,
      dueDate: snoozed.dueDate,
    });
    expect(loaded.easeFactor).toBeCloseTo(2.18, 2);
  });
});
