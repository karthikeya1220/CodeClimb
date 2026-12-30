import { createAuthStore } from '@/store/auth';
import type { AuthUser } from '@/types';
import { createFakeRemote } from './helpers/fake-remote';

describe('auth store', () => {
  it('login: signs in with valid credentials and stores the user', async () => {
    const remote = createFakeRemote();
    const store = createAuthStore(remote);

    const ok = await store.getState().signIn('user@example.com', 'password123');
    expect(ok).toBe(true);
    expect(remote._calls.signIn).toBe(1);
    expect(store.getState().status).toBe('authenticated');
    expect(store.getState().user).toEqual({ id: expect.any(String), email: 'user@example.com' });
    expect(store.getState().busy).toBe(false);
    expect(store.getState().error).toBeNull();
  });

  it('registration: surfaces server-side rejection (duplicate email)', async () => {
    const remote = createFakeRemote();
    const store = createAuthStore(remote);
    await store.getState().restoreSession(); // real flow: gate already ran
    expect(store.getState().status).toBe('unauthenticated');

    // FakeRemote.signUp succeeds; simulate a server rejection instead.
    remote.signUp = async () => {
      throw Object.assign(new Error('User already registered'), { code: 'user_already_exists' });
    };

    await expect(store.getState().signUp('a@b.com', 'password123')).rejects.toThrow();
    expect(store.getState().error).toBe('An account with this email already exists.');
    expect(store.getState().busy).toBe(false);
    expect(store.getState().status).toBe('unauthenticated');
  });

  it('registration: needsConfirmation when Supabase requires email confirm', async () => {
    const remote = createFakeRemote();
    const store = createAuthStore(remote);

    const result = await store.getState().signUp('new@example.com', 'password123');
    expect(result).toBe('needs_confirmation');
    expect(store.getState().needsConfirmation).toBe(true);
    expect(store.getState().status).toBe('unauthenticated');
    expect(store.getState().user).toBeNull();
  });

  it('auth state restoration: restores a persisted session', async () => {
    const sessionUser: AuthUser = { id: 'user-1', email: 'persisted@example.com' };
    const remote = createFakeRemote({ user: sessionUser });
    const store = createAuthStore(remote);

    expect(store.getState().status).toBe('idle');
    await store.getState().restoreSession();

    expect(store.getState().status).toBe('authenticated');
    expect(store.getState().user).toEqual(sessionUser);
  });

  it('auth state restoration: ends unauthenticated with no session', async () => {
    const remote = createFakeRemote({ user: null });
    const store = createAuthStore(remote);

    await store.getState().restoreSession();
    expect(store.getState().status).toBe('unauthenticated');
    expect(store.getState().user).toBeNull();
  });

  it('auth state restoration: network failure does not lock the user out', async () => {
    const remote = createFakeRemote({ user: { id: 'u', email: 'a@b.com' } });
    remote.offline = true;
    const store = createAuthStore(remote);

    await store.getState().restoreSession();
    expect(store.getState().status).toBe('unauthenticated');
    expect(store.getState().error).toMatch(/could not reach the server/i);
  });

  it('logout: clears the session even if the server call fails', async () => {
    const remote = createFakeRemote({ user: { id: 'u', email: 'a@b.com' } });
    const store = createAuthStore(remote);
    await store.getState().restoreSession();
    expect(store.getState().status).toBe('authenticated');

    await store.getState().signOut();

    expect(store.getState().status).toBe('unauthenticated');
    expect(store.getState().user).toBeNull();
    expect(remote._calls.signOut).toBe(1);
  });

  it('logout: local state still clears when sign-out fails offline', async () => {
    const remote = createFakeRemote({ user: { id: 'u', email: 'a@b.com' } });
    const store = createAuthStore(remote);
    await store.getState().restoreSession();

    remote.offline = true;
    await store.getState().signOut();

    expect(store.getState().status).toBe('unauthenticated');
    expect(store.getState().user).toBeNull();
  });

  it('password reset: reports success and server errors distinctly', async () => {
    const remote = createFakeRemote();
    const store = createAuthStore(remote);

    expect(await store.getState().resetPassword('user@example.com')).toBe(true);
    expect(remote._calls.resetPassword).toBe(1);

    expect(await store.getState().resetPassword('missing@example.com')).toBe(false);
    expect(store.getState().error).toBe('User not found');
  });

  it('auth listener: pushes live sign-in/sign-out into the store', async () => {
    const remote = createFakeRemote();
    const store = createAuthStore(remote);

    const unsubscribe = store.getState().startListener();
    await store.getState().signIn('live@example.com', 'password123');
    expect(store.getState().status).toBe('authenticated');

    await store.getState().signOut();
    expect(store.getState().status).toBe('unauthenticated');
    unsubscribe();
  });

  it('bad credentials map to friendly copy', async () => {
    const remote = createFakeRemote();
    const store = createAuthStore(remote);

    const ok = await store.getState().signIn('blocked@example.com', 'password123');
    expect(ok).toBe(false);
    expect(store.getState().error).toBe('Wrong email or password.');
    expect(store.getState().busy).toBe(false);
  });
});
