import { loadDismissedRecs } from '@/db/upsolve';
import { useRecommendationsStore } from '@/store/recommendations';
import { createFakeDb } from './helpers/fake-db';

describe('shared recommendations dismissal store', () => {
  beforeEach(() => {
    useRecommendationsStore.getState().reset();
  });

  it('loads dismissed ids once per user, then dismisses and restores optimistically', async () => {
    const db = createFakeDb();
    const store = useRecommendationsStore.getState();

    await store.load(db, 'user-1');
    expect(useRecommendationsStore.getState().loadedFor).toBe('user-1');
    expect(useRecommendationsStore.getState().dismissedIds).toEqual([]);

    await useRecommendationsStore.getState().dismiss(db, 'user-1', 'lc-prog-medium');
    expect(useRecommendationsStore.getState().dismissedIds).toContain('lc-prog-medium');
    expect(await loadDismissedRecs(db, 'user-1')).toEqual(['lc-prog-medium']);

    // A second screen calling load for the same user does not refetch.
    await useRecommendationsStore.getState().load(db, 'user-1');
    expect(useRecommendationsStore.getState().dismissedIds).toEqual(['lc-prog-medium']);

    await useRecommendationsStore.getState().restore(db, 'user-1');
    expect(useRecommendationsStore.getState().dismissedIds).toEqual([]);
    expect(await loadDismissedRecs(db, 'user-1')).toEqual([]);

    await useRecommendationsStore.getState().load(db, 'user-2');
    expect(useRecommendationsStore.getState().loadedFor).toBe('user-2');
    expect(useRecommendationsStore.getState().dismissedIds).toEqual([]);
  });
});
