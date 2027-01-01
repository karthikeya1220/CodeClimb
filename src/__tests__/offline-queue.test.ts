import { RemoteError } from '@/lib/errors';
import { clearUserCache, loadCachedProfile, saveCache } from '@/offline/cache';
import {
  clearUserOps,
  enqueueOp,
  listOps,
  pruneStaleFailedOps,
  RETRY_BACKOFF_BASE_MS,
  RETRY_BACKOFF_MAX_MS,
  retryBackoffMs,
  retryFailedOps,
} from '@/offline/queue';
import { flushQueue } from '@/offline/sync';
import { createFakeDb } from './helpers/fake-db';
import { createFakeRemote } from './helpers/fake-remote';

const USER = 'user-1';
const NOW = Date.parse('2026-12-31T10:00:00.000Z');

async function enqueueProfileEdit(db: ReturnType<typeof createFakeDb>) {
  return enqueueOp(db, {
    userId: USER,
    kind: 'profile.update',
    payload: { displayName: 'Offline', dailyGoal: 3, onboardingCompleted: false },
  });
}

describe('offline queue — retry backoff', () => {
  it('doubles the wait per failure and caps it', () => {
    expect(retryBackoffMs(1)).toBe(RETRY_BACKOFF_BASE_MS);
    expect(retryBackoffMs(2)).toBe(RETRY_BACKOFF_BASE_MS * 2);
    expect(retryBackoffMs(3)).toBe(RETRY_BACKOFF_BASE_MS * 4);
    expect(retryBackoffMs(50)).toBe(RETRY_BACKOFF_MAX_MS);
    expect(retryBackoffMs(0)).toBe(RETRY_BACKOFF_BASE_MS);
  });

  it('records attempts and waits before the next automatic retry', async () => {
    const db = createFakeDb();
    const remote = createFakeRemote();
    await enqueueProfileEdit(db);

    let calls = 0;
    const originalUpsert = remote.upsertProfile.bind(remote);
    remote.upsertProfile = async (input) => {
      calls += 1;
      throw new RemoteError('Temporary server failure', { network: false });
    };

    const first = await flushQueue(db, remote, USER, NOW);
    expect(first).toEqual({ synced: 0, failed: 1 });
    expect(calls).toBe(1);

    const afterFirst = await listOps(db, USER);
    expect(afterFirst[0]).toMatchObject({
      status: 'failed',
      attempts: 1,
      nextAttemptAt: new Date(NOW + RETRY_BACKOFF_BASE_MS).toISOString(),
    });

    // Before the backoff window ends, automatic flush leaves the op alone.
    remote.upsertProfile = originalUpsert;
    const early = await flushQueue(db, remote, USER, NOW + 1_000);
    expect(early).toEqual({ synced: 0, failed: 0 });
    expect((await listOps(db, USER))[0].status).toBe('failed');

    // Once the window passes, the op is retried and succeeds.
    const due = await flushQueue(db, remote, USER, NOW + RETRY_BACKOFF_BASE_MS);
    expect(due).toEqual({ synced: 1, failed: 0 });
    expect(await listOps(db, USER)).toHaveLength(0);
    expect(remote._profiles.get(USER)?.displayName).toBe('Offline');
  });

  it('grows the delay after a second failure', async () => {
    const db = createFakeDb();
    const remote = createFakeRemote();
    await enqueueProfileEdit(db);
    remote.upsertProfile = async () => {
      throw new RemoteError('Still failing', { network: false });
    };

    await flushQueue(db, remote, USER, NOW);
    const secondAttemptAt = NOW + RETRY_BACKOFF_BASE_MS;
    await flushQueue(db, remote, USER, secondAttemptAt);

    const op = (await listOps(db, USER))[0];
    expect(op.attempts).toBe(2);
    expect(op.nextAttemptAt).toBe(
      new Date(secondAttemptAt + RETRY_BACKOFF_BASE_MS * 2).toISOString(),
    );
  });

  it('manual retry clears the backoff and retries now', async () => {
    const db = createFakeDb();
    const remote = createFakeRemote();
    await enqueueProfileEdit(db);
    remote.upsertProfile = async () => {
      throw new RemoteError('Temporary failure', { network: false });
    };
    await flushQueue(db, remote, USER, NOW);

    await retryFailedOps(db, USER);
    const requeued = (await listOps(db, USER))[0];
    expect(requeued).toMatchObject({
      status: 'pending',
      attempts: 0,
      nextAttemptAt: null,
      error: null,
    });

    remote.upsertProfile = async (input) => ({
      id: input.id,
      displayName: input.displayName,
      dailyGoal: input.dailyGoal,
      onboardingCompleted: input.onboardingCompleted,
      createdAt: new Date(NOW).toISOString(),
      updatedAt: new Date(NOW).toISOString(),
    });
    const result = await flushQueue(db, remote, USER, NOW + 1);
    expect(result).toEqual({ synced: 1, failed: 0 });
  });
});

describe('offline queue — pruning', () => {
  it('drops failed ops older than the retention window and keeps recent ones', async () => {
    const db = createFakeDb();
    await enqueueProfileEdit(db);
    await enqueueProfileEdit(db);
    db._rows.ops[0].status = 'failed';
    db._rows.ops[0].created_at = new Date(NOW - 31 * 86_400_000).toISOString();
    db._rows.ops[1].status = 'failed';
    db._rows.ops[1].created_at = new Date(NOW - 2 * 86_400_000).toISOString();
    const keptId = db._rows.ops[1].id;

    await pruneStaleFailedOps(db, USER, NOW);

    const remaining = await listOps(db, USER);
    expect(remaining).toHaveLength(1);
    expect(remaining[0].id).toBe(keptId);
  });

  it('measures failure age from the last attempt, not from when it was queued', async () => {
    const db = createFakeDb();
    await enqueueProfileEdit(db);
    await enqueueProfileEdit(db);

    // Queued 40 days ago but only failed an hour ago: still retryable.
    db._rows.ops[0].status = 'failed';
    db._rows.ops[0].created_at = new Date(NOW - 40 * 86_400_000).toISOString();
    db._rows.ops[0].next_attempt_at = new Date(NOW - 3_600_000).toISOString();

    // Queued 40 days ago and last failed 31 days ago: permanently stuck.
    db._rows.ops[1].status = 'failed';
    db._rows.ops[1].created_at = new Date(NOW - 40 * 86_400_000).toISOString();
    db._rows.ops[1].next_attempt_at = new Date(NOW - 31 * 86_400_000).toISOString();

    const recentlyFailingId = db._rows.ops[0].id;
    await pruneStaleFailedOps(db, USER, NOW);

    const remaining = await listOps(db, USER);
    expect(remaining).toHaveLength(1);
    expect(remaining[0].id).toBe(recentlyFailingId);
  });
});

describe('offline queue — manual retry during a concurrent flush', () => {
  it('picks up ops re-queued while another flush is in flight', async () => {
    const db = createFakeDb();
    const remote = createFakeRemote();

    // Op A fails once and waits in backoff.
    await enqueueOp(db, {
      userId: USER,
      kind: 'profile.update',
      payload: { displayName: 'First', dailyGoal: 3, onboardingCompleted: false },
    });
    const realUpsert = remote.upsertProfile.bind(remote);
    remote.upsertProfile = async () => {
      throw new RemoteError('Temporary server failure', { network: false });
    };
    await flushQueue(db, remote, USER, NOW);
    expect((await listOps(db, USER))[0].status).toBe('failed');

    // Op B queues behind it; its upload blocks on a gate so flush #1 stays
    // in flight while the user taps Retry.
    await enqueueOp(db, {
      userId: USER,
      kind: 'profile.update',
      payload: { displayName: 'Second', dailyGoal: 3, onboardingCompleted: false },
    });

    let releaseGate: (() => void) | null = null;
    const gate = new Promise<void>((resolve) => {
      releaseGate = resolve;
    });
    let announceGate: (() => void) | null = null;
    const gateReached = new Promise<void>((resolve) => {
      announceGate = resolve;
    });
    let firstAttempts = 0;
    remote.upsertProfile = async (input) => {
      if (input.displayName === 'First') {
        firstAttempts += 1;
        if (firstAttempts === 1) throw new RemoteError('Still failing', { network: false });
        return realUpsert(input);
      }
      announceGate?.();
      await gate;
      return realUpsert(input);
    };

    const inFlightFlush = flushQueue(db, remote, USER, NOW + RETRY_BACKOFF_BASE_MS + 1_000);
    await gateReached;

    // A failed again inside flush #1; the user taps Retry while B is stuck
    // mid-upload.
    await retryFailedOps(db, USER);
    const retryResult = await flushQueue(db, remote, USER, NOW);
    expect(retryResult).toEqual({ synced: 0, failed: 0 });
    // Without the follow-up run, A would sit as pending here until the next
    // connectivity event.
    const during = await listOps(db, USER);
    expect(during.find((op) => op.id === 1)?.status).toBe('pending');

    releaseGate!();
    const first = await inFlightFlush;

    // Flush #1 applied B, then looped once for the retried A.
    expect(first).toEqual({ synced: 2, failed: 1 });
    expect(await listOps(db, USER)).toHaveLength(0);
    expect(firstAttempts).toBe(2);
    // A was applied last, in the follow-up run.
    expect(remote._profiles.get(USER)?.displayName).toBe('First');
  });
});

describe('offline queue — concurrent flush mutex', () => {
  it('applies a pending op only once when two flushes overlap', async () => {
    const db = createFakeDb();
    const remote = createFakeRemote();
    await enqueueProfileEdit(db);

    let releaseUpload: (() => void) | null = null;
    const uploadGate = new Promise<void>((resolve) => {
      releaseUpload = resolve;
    });
    let uploads = 0;
    const originalUpsert = remote.upsertProfile.bind(remote);
    remote.upsertProfile = async (input) => {
      uploads += 1;
      await uploadGate;
      return originalUpsert(input);
    };

    const first = flushQueue(db, remote, USER, NOW);
    const second = await flushQueue(db, remote, USER, NOW);
    expect(second).toEqual({ synced: 0, failed: 0 });

    // Let the first flush reach the in-flight upload before releasing it.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(uploads).toBe(1);
    releaseUpload!();
    await expect(first).resolves.toEqual({ synced: 1, failed: 0 });
    expect(uploads).toBe(1);
  });
});

describe('offline queue — sign-out cleanup', () => {
  it('clears cached server rows and queued ops for one user only', async () => {
    const db = createFakeDb();
    const remote = createFakeRemote();
    remote._profiles.set(USER, {
      id: USER,
      displayName: 'Cached',
      dailyGoal: 3,
      onboardingCompleted: false,
      createdAt: new Date(NOW).toISOString(),
      updatedAt: new Date(NOW).toISOString(),
    });

    await saveCache(db, USER, 'profile', remote._profiles.get(USER));
    await saveCache(db, 'user-2', 'profile', { ...remote._profiles.get(USER)!, id: 'user-2' });
    await enqueueProfileEdit(db);

    await clearUserCache(db, USER);
    await clearUserOps(db, USER);

    expect(await loadCachedProfile(db, USER)).toBeNull();
    expect(await loadCachedProfile(db, 'user-2')).not.toBeNull();
    expect(await listOps(db, USER)).toEqual([]);
  });
});
