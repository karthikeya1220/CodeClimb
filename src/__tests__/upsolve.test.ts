import {
  addUpsolveItem,
  clearDismissedRecs,
  deleteUpsolveItem,
  dismissRec,
  loadDismissedRecs,
  loadUpsolveItems,
  toggleUpsolveDone,
} from '@/db/upsolve';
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
