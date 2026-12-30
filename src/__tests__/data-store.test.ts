import { createDataStore } from '@/store/data';
import { listOps } from '@/offline/queue';
import { RemoteError } from '@/lib/errors';
import { DEFAULT_MILESTONES } from '@/lib/validation';
import { createFakeDb } from './helpers/fake-db';
import { createFakeRemote } from './helpers/fake-remote';

const USER = 'user-1';

function seedProfile(
  remote: ReturnType<typeof createFakeRemote>,
  overrides: Partial<{
    displayName: string;
    dailyGoal: number;
    onboardingCompleted: boolean;
    updatedAt: string;
  }> = {},
  userId = USER,
) {
  remote._profiles.set(userId, {
    id: userId,
    displayName: overrides.displayName ?? 'Seed Name',
    dailyGoal: overrides.dailyGoal ?? 3,
    onboardingCompleted: overrides.onboardingCompleted ?? false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: overrides.updatedAt ?? '2026-01-01T00:00:00.000Z',
  });
}

describe('data store — load', () => {
  it('shows cached data immediately when the network fails (offline)', async () => {
    const db = createFakeDb();
    const remote = createFakeRemote();
    seedProfile(remote, { displayName: 'Online Name' });

    const onlineStore = createDataStore(remote);
    await onlineStore.getState().load(db, USER);
    expect(onlineStore.getState().fromCache).toBe(false);

    // "App restart, now offline": fresh store, same SQLite, network down.
    remote.offline = true;
    const offlineStore = createDataStore(remote);
    await offlineStore.getState().load(db, USER);

    expect(offlineStore.getState().status).toBe('ready');
    expect(offlineStore.getState().fromCache).toBe(true);
    expect(offlineStore.getState().error).toBeNull();
    expect(offlineStore.getState().profile?.displayName).toBe('Online Name');
  });

  it('reports an error only when offline with no cache', async () => {
    const db = createFakeDb();
    const remote = createFakeRemote();
    remote.offline = true;

    const store = createDataStore(remote);
    await store.getState().load(db, USER);

    expect(store.getState().status).toBe('error');
    expect(store.getState().error).toBeTruthy();
    expect(store.getState().fromCache).toBe(false);
  });

  it('replaces stale cache with fresh server data when online', async () => {
    const db = createFakeDb();
    const remote = createFakeRemote();
    seedProfile(remote, { displayName: 'First' });
    const store1 = createDataStore(remote);
    await store1.getState().load(db, USER);

    seedProfile(remote, { displayName: 'Second', updatedAt: '2026-02-01T00:00:00.000Z' });
    const store2 = createDataStore(remote);
    await store2.getState().load(db, USER);

    expect(store2.getState().profile?.displayName).toBe('Second');
    expect(store2.getState().fromCache).toBe(false);
  });
});

describe('data store — onboarding completion', () => {
  it('saves profile, accounts and milestones together', async () => {
    const db = createFakeDb();
    const remote = createFakeRemote();
    seedProfile(remote);
    const store = createDataStore(remote);
    await store.getState().load(db, USER);

    // The onboarding screen's completion sequence: accounts → goals → profile.
    await store.getState().saveAccount(db, USER, { platform: 'leetcode', username: 'neal_wu' });
    await store.getState().saveAccount(db, USER, { platform: 'codechef', username: 'joffan' });
    await store.getState().saveGoals(
      db,
      USER,
      DEFAULT_MILESTONES.map((entry) => ({
        platform: entry.platform,
        goalType: entry.goalType,
        targetValue: entry.targetValue,
      })),
    );
    await store.getState().updateProfile(db, USER, {
      displayName: 'New Climber',
      dailyGoal: 5,
      onboardingCompleted: true,
    });

    // Gate input: profile now reports onboarding done.
    expect(store.getState().profile?.onboardingCompleted).toBe(true);
    expect(store.getState().profile?.displayName).toBe('New Climber');
    expect(store.getState().profile?.dailyGoal).toBe(5);

    // Server mirrors everything…
    expect(remote._profiles.get(USER)?.onboardingCompleted).toBe(true);
    expect(remote._accounts.get(USER)).toHaveLength(2);
    expect(remote._goals.get(USER)).toHaveLength(3);

    // …and every account is 'unverified' — entering a username is not
    // verification.
    for (const account of remote._accounts.get(USER) ?? []) {
      expect(account.verificationStatus).toBe('unverified');
    }

    // Milestone defaults came through.
    expect(remote._goals.get(USER)?.map((goal) => goal.targetValue)).toEqual([500, 1400, 4]);

    // Nothing was queued — all writes reached the server.
    expect(await listOps(db, USER)).toHaveLength(0);
    expect(store.getState().unsyncedCount).toBe(0);
  });
});

describe('data store — account management', () => {
  it('creates an account', async () => {
    const db = createFakeDb();
    const remote = createFakeRemote();
    const store = createDataStore(remote);

    await store.getState().saveAccount(db, USER, { platform: 'codeforces', username: 'tourist' });

    expect(store.getState().accounts).toHaveLength(1);
    expect(store.getState().accounts[0]).toMatchObject({
      platform: 'codeforces',
      username: 'tourist',
      verificationStatus: 'unverified',
    });
    expect(remote._accounts.get(USER)).toHaveLength(1);
  });

  it('edits an existing account in place (same id)', async () => {
    const db = createFakeDb();
    const remote = createFakeRemote();
    const store = createDataStore(remote);

    await store.getState().saveAccount(db, USER, { platform: 'leetcode', username: 'old_name' });
    const id = store.getState().accounts[0].id;

    await store
      .getState()
      .saveAccount(db, USER, { id, platform: 'leetcode', username: 'new_name' });

    expect(store.getState().accounts).toHaveLength(1);
    expect(store.getState().accounts[0].id).toBe(id);
    expect(store.getState().accounts[0].username).toBe('new_name');
    expect(remote._accounts.get(USER)).toHaveLength(1);
    expect(remote._accounts.get(USER)?.[0].username).toBe('new_name');
  });

  it('prevents duplicate links for the same platform', async () => {
    const db = createFakeDb();
    const remote = createFakeRemote();
    const store = createDataStore(remote);

    await store.getState().saveAccount(db, USER, { platform: 'leetcode', username: 'first' });

    await expect(
      store.getState().saveAccount(db, USER, { platform: 'leetcode', username: 'second' }),
    ).rejects.toThrow('A leetcode account is already linked.');
    expect(store.getState().error).toBe('A leetcode account is already linked.');
    expect(store.getState().accounts).toHaveLength(1);
    expect(remote._accounts.get(USER)).toHaveLength(1);
  });

  it('disconnects an account', async () => {
    const db = createFakeDb();
    const remote = createFakeRemote();
    const store = createDataStore(remote);

    await store.getState().saveAccount(db, USER, { platform: 'leetcode', username: 'neal_wu' });
    await store.getState().saveAccount(db, USER, { platform: 'codeforces', username: 'tourist' });
    const target = store.getState().accounts[0];

    await store.getState().disconnectAccount(db, USER, target.id);

    expect(store.getState().accounts).toHaveLength(1);
    expect(store.getState().accounts[0].platform).toBe('codeforces');
    expect(remote._accounts.get(USER)).toHaveLength(1);
    expect(remote._accounts.get(USER)?.[0].platform).toBe('codeforces');
  });

  it('restores the previous account when an edit is rejected by the server', async () => {
    const db = createFakeDb();
    const remote = createFakeRemote();
    const store = createDataStore(remote);

    await store.getState().saveAccount(db, USER, { platform: 'leetcode', username: 'original' });
    const id = store.getState().accounts[0].id;

    remote.upsertAccount = async () => {
      throw new RemoteError('Permission denied', { network: false, code: '42501' });
    };

    await expect(
      store.getState().saveAccount(db, USER, { id, platform: 'leetcode', username: 'edited' }),
    ).rejects.toThrow('Permission denied');

    expect(store.getState().accounts).toHaveLength(1);
    expect(store.getState().accounts[0]).toMatchObject({ id, username: 'original' });
    expect(store.getState().error).toBe('Permission denied');
  });

  it('never persists a verified status from the client', async () => {
    const db = createFakeDb();
    const remote = createFakeRemote();
    const store = createDataStore(remote);

    await store.getState().saveAccount(db, USER, { platform: 'leetcode', username: 'sneaky' });
    expect(remote._accounts.get(USER)?.[0].verificationStatus).toBe('unverified');
    expect(store.getState().accounts[0].verificationStatus).toBe('unverified');
  });
});

describe('data store — offline queue & sync', () => {
  it('queues an offline account link and syncs it when back online', async () => {
    const db = createFakeDb();
    const remote = createFakeRemote();
    const store = createDataStore(remote);
    await store.getState().load(db, USER);

    // Offline: optimistic local state + queued op, server untouched.
    remote.offline = true;
    await store
      .getState()
      .saveAccount(db, USER, { platform: 'leetcode', username: 'offline_user' });

    expect(store.getState().accounts).toHaveLength(1);
    expect(store.getState().fromCache).toBe(true);
    expect(store.getState().unsyncedCount).toBe(1);
    expect(remote._accounts.get(USER) ?? []).toHaveLength(0);

    const queued = await listOps(db, USER, 'pending');
    expect(queued).toHaveLength(1);
    expect(queued[0].kind).toBe('account.upsert');

    // Back online: flush pushes the queued edit.
    remote.offline = false;
    await store.getState().flush(db, USER);

    expect(store.getState().unsyncedCount).toBe(0);
    expect(remote._accounts.get(USER)).toHaveLength(1);
    expect(remote._accounts.get(USER)?.[0].username).toBe('offline_user');
    expect(store.getState().accounts[0].username).toBe('offline_user');
    expect(store.getState().fromCache).toBe(false);

    const ops = await listOps(db, USER);
    expect(ops[0].status).toBe('synced');
  });

  it('queues an offline profile edit and syncs it later', async () => {
    const db = createFakeDb();
    const remote = createFakeRemote();
    seedProfile(remote);
    const store = createDataStore(remote);
    await store.getState().load(db, USER);

    remote.offline = true;
    await store.getState().updateProfile(db, USER, {
      displayName: 'Offline Edit',
      dailyGoal: 7,
      onboardingCompleted: true,
    });

    expect(store.getState().profile?.displayName).toBe('Offline Edit');
    expect(store.getState().unsyncedCount).toBe(1);
    expect(remote._profiles.get(USER)?.displayName).toBe('Seed Name');

    remote.offline = false;
    await store.getState().flush(db, USER);

    expect(remote._profiles.get(USER)?.displayName).toBe('Offline Edit');
    expect(remote._profiles.get(USER)?.dailyGoal).toBe(7);
    expect(store.getState().unsyncedCount).toBe(0);
  });

  it('queues offline create then edit of the same account without sending a local id', async () => {
    const db = createFakeDb();
    const remote = createFakeRemote();
    const seenIds: (string | undefined)[] = [];
    const origUpsert = remote.upsertAccount.bind(remote);
    remote.upsertAccount = async (input) => {
      seenIds.push(input.id);
      return origUpsert(input);
    };

    const store = createDataStore(remote);
    await store.getState().load(db, USER);

    remote.offline = true;
    await store.getState().saveAccount(db, USER, { platform: 'leetcode', username: 'first' });
    const localId = store.getState().accounts[0].id;
    expect(localId.startsWith('local-')).toBe(true);

    await store
      .getState()
      .saveAccount(db, USER, { id: localId, platform: 'leetcode', username: 'second' });
    expect(store.getState().unsyncedCount).toBe(2);

    remote.offline = false;
    await store.getState().flush(db, USER);

    expect(seenIds.every((id) => id === undefined || !id.startsWith('local-'))).toBe(true);
    expect(store.getState().accounts).toHaveLength(1);
    expect(store.getState().accounts[0].username).toBe('second');
    expect(remote._accounts.get(USER)).toHaveLength(1);
    expect(remote._accounts.get(USER)?.[0].username).toBe('second');
    expect(store.getState().unsyncedCount).toBe(0);
  });

  it('queues a disconnect performed offline and applies it on flush', async () => {
    const db = createFakeDb();
    const remote = createFakeRemote();
    const store = createDataStore(remote);
    await store.getState().saveAccount(db, USER, { platform: 'leetcode', username: 'to_remove' });
    const id = store.getState().accounts[0].id;

    remote.offline = true;
    await store.getState().disconnectAccount(db, USER, id);
    expect(store.getState().accounts).toHaveLength(0);
    expect(store.getState().unsyncedCount).toBe(1);
    expect(remote._accounts.get(USER)).toHaveLength(1);

    remote.offline = false;
    await store.getState().flush(db, USER);
    expect(remote._accounts.get(USER)).toHaveLength(0);
    expect(store.getState().unsyncedCount).toBe(0);
  });

  it('never overwrites newer server data with a stale queued write', async () => {
    const db = createFakeDb();
    const remote = createFakeRemote();
    seedProfile(remote, { displayName: 'Original', updatedAt: '2026-01-01T00:00:00.000Z' });
    const store = createDataStore(remote);
    await store.getState().load(db, USER);

    // The user goes offline…
    remote.offline = true;
    await store.getState().updateProfile(db, USER, {
      displayName: 'Offline Change',
      dailyGoal: 4,
      onboardingCompleted: false,
    });
    expect(store.getState().unsyncedCount).toBe(1);

    // …meanwhile another device writes a NEWER profile row.
    seedProfile(remote, {
      displayName: 'Newer Server Value',
      dailyGoal: 9,
      updatedAt: '2026-06-01T00:00:00.000Z',
    });

    // Reconnect: the stale local write must lose.
    remote.offline = false;
    await store.getState().flush(db, USER);

    expect(remote._profiles.get(USER)?.displayName).toBe('Newer Server Value');
    expect(remote._profiles.get(USER)?.dailyGoal).toBe(9);
    expect(store.getState().profile?.displayName).toBe('Newer Server Value');

    // The rejected edit is failed with a visible reason — not swallowed.
    const ops = await listOps(db, USER);
    expect(ops).toHaveLength(1);
    expect(ops[0].status).toBe('failed');
    expect(ops[0].error).toMatch(/another device/i);
    expect(store.getState().unsyncedCount).toBe(1);
  });

  it('keeps failed sync errors visible instead of dropping them', async () => {
    const db = createFakeDb();
    const remote = createFakeRemote();
    const store = createDataStore(remote);
    await store.getState().load(db, USER);

    remote.offline = true;
    await store.getState().saveAccount(db, USER, { platform: 'leetcode', username: 'will_fail' });

    // Server-side rejection (not a network error) on flush.
    remote.offline = false;
    remote.upsertAccount = async () => {
      throw new RemoteError('duplicate key value violates unique constraint', {
        network: false,
        code: '23505',
      });
    };

    await store.getState().flush(db, USER);

    const ops = await listOps(db, USER);
    expect(ops[0].status).toBe('failed');
    expect(ops[0].error).toMatch(/duplicate key/i);
    expect(store.getState().unsyncedCount).toBe(1);
    expect(store.getState().error).toMatch(/duplicate key/i);
  });
});

describe('data store — sign-out isolation', () => {
  it('reset() clears memory but keeps per-user cache for offline re-login', async () => {
    const db = createFakeDb();
    const remote = createFakeRemote();
    seedProfile(remote);
    const store = createDataStore(remote);
    await store.getState().load(db, USER);
    expect(store.getState().profile).not.toBeNull();

    store.getState().reset();
    expect(store.getState().profile).toBeNull();
    expect(store.getState().accounts).toHaveLength(0);
    expect(store.getState().status).toBe('idle');

    // Another user on the same device never sees the first user's cache.
    const otherStore = createDataStore(remote);
    remote.offline = true;
    await otherStore.getState().load(db, 'user-2');
    expect(otherStore.getState().profile).toBeNull();

    // The original user still gets their cache back offline.
    const relogin = createDataStore(remote);
    await relogin.getState().load(db, USER);
    expect(relogin.getState().profile?.displayName).toBe('Seed Name');
  });
});
