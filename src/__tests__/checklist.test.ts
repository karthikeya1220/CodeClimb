import {
  addChecklistTask,
  deleteChecklistTask,
  loadChecklistForDate,
  toggleChecklistTask,
} from '@/db/checklist';
import { createFakeDb } from './helpers/fake-db';

describe('daily checklist persistence (SQLite v10)', () => {
  it('adds, toggles, deletes, and isolates checklist tasks per user and date', async () => {
    const db = createFakeDb();

    const t1 = await addChecklistTask(db, 'user-1', '2026-12-31', 'Solve 1 Medium DP problem');
    await addChecklistTask(db, 'user-1', '2026-12-30', 'Yesterday task');
    await addChecklistTask(db, 'user-2', '2026-12-31', 'Other user task');

    const user1Today = await loadChecklistForDate(db, 'user-1', '2026-12-31');
    expect(user1Today).toHaveLength(1);
    expect(user1Today[0]).toMatchObject({ title: 'Solve 1 Medium DP problem', done: false });

    await toggleChecklistTask(db, 'user-1', t1.id, true);
    expect((await loadChecklistForDate(db, 'user-1', '2026-12-31'))[0].done).toBe(true);

    // Cross-user toggle/delete must not touch another user's task.
    await toggleChecklistTask(db, 'user-2', t1.id, false);
    expect((await loadChecklistForDate(db, 'user-1', '2026-12-31'))[0].done).toBe(true);
    await deleteChecklistTask(db, 'user-2', t1.id);
    expect(await loadChecklistForDate(db, 'user-1', '2026-12-31')).toHaveLength(1);

    await deleteChecklistTask(db, 'user-1', t1.id);
    expect(await loadChecklistForDate(db, 'user-1', '2026-12-31')).toHaveLength(0);
  });

  it('rejects empty or whitespace-only titles', async () => {
    const db = createFakeDb();
    await expect(addChecklistTask(db, 'user-1', '2026-12-31', '   ')).rejects.toThrow(/empty/i);
  });
});
