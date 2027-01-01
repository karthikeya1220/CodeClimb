import { create } from 'zustand';

import { friendlyAuthMessage } from '@/lib/errors';
import type { Remote } from '@/lib/remote';
import { getRemote } from '@/lib/remote-singleton';
import type { AuthUser } from '@/types';

export type AuthStatus =
  | 'idle'
  /** Restoring a persisted session on launch (splash gate). */
  | 'restoring'
  | 'authenticated'
  | 'unauthenticated';

type AuthState = {
  status: AuthStatus;
  user: AuthUser | null;
  /** True right after registration when Supabase requires email confirmation. */
  needsConfirmation: boolean;
  /** Copy for the current form-level error; never silently swallowed. */
  error: string | null;
  /** True while a submit is in flight (disables buttons). */
  busy: boolean;

  /** Reads the persisted session once on launch. */
  restoreSession: () => Promise<void>;
  /** Subscribes to auth state changes; returns an unsubscribe function. */
  startListener: () => () => void;

  signIn: (email: string, password: string) => Promise<boolean>;
  signUp: (email: string, password: string) => Promise<'signed_in' | 'needs_confirmation'>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<boolean>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<boolean>;
  changeEmail: (currentPassword: string, newEmail: string) => Promise<boolean>;
  deleteUserAccount: (currentPassword: string) => Promise<boolean>;
  clearError: () => void;
};

/** Maps a failed re-authentication to copy the user can act on. */
function accountChangeMessage(cause: unknown): string {
  const code = (cause as { code?: string } | null)?.code ?? null;
  if (code === 'invalid_credentials') {
    return 'Current password is wrong.';
  }
  return friendlyAuthMessage(cause);
}

/**
 * Auth store factory — takes a `Remote` so tests inject fakes directly
 * (no `jest.mock`). The app uses `useAuthStore`, wired to Supabase.
 */
export function createAuthStore(remote: Remote) {
  return create<AuthState>((set, get) => ({
    status: 'idle',
    user: null,
    needsConfirmation: false,
    error: null,
    busy: false,

    restoreSession: async () => {
      if (get().status === 'restoring') {
        return;
      }
      set({ status: 'restoring', error: null });
      try {
        const user = await remote.getSessionUser();
        set(user ? { status: 'authenticated', user } : { status: 'unauthenticated', user: null });
      } catch (cause) {
        // A failed restore must not lock the user out — treat as signed out
        // but surface the error so it isn't silent.
        set({ status: 'unauthenticated', user: null, error: friendlyAuthMessage(cause) });
      }
    },

    startListener: () => {
      try {
        return remote.onAuthChange((user) => {
          if (user) {
            set({ status: 'authenticated', user, error: null });
          } else {
            set({ status: 'unauthenticated', user: null, needsConfirmation: false });
          }
        });
      } catch {
        // Not configured (or client init failed): no live updates, but the
        // app must keep running — restoreSession already surfaced the error.
        return () => {};
      }
    },

    signIn: async (email, password) => {
      set({ busy: true, error: null });
      try {
        const user = await remote.signIn(email, password);
        set({ status: 'authenticated', user, busy: false, needsConfirmation: false });
        return true;
      } catch (cause) {
        set({ busy: false, error: friendlyAuthMessage(cause) });
        return false;
      }
    },

    signUp: async (email, password) => {
      set({ busy: true, error: null });
      try {
        const result = await remote.signUp(email, password);
        if (result.needsConfirmation || !result.user) {
          set({ busy: false, needsConfirmation: true, status: 'unauthenticated' });
          return 'needs_confirmation';
        }
        // Some projects have confirmation disabled: session comes back.
        set({ status: 'authenticated', user: result.user, busy: false });
        return 'signed_in';
      } catch (cause) {
        set({ busy: false, error: friendlyAuthMessage(cause) });
        throw cause;
      }
    },

    signOut: async () => {
      set({ busy: true, error: null });
      try {
        await remote.signOut();
      } catch (cause) {
        // Local state still clears — the user asked to leave this device.
        set({ error: friendlyAuthMessage(cause) });
      } finally {
        set({
          status: 'unauthenticated',
          user: null,
          busy: false,
          needsConfirmation: false,
        });
      }
    },

    resetPassword: async (email) => {
      set({ busy: true, error: null });
      try {
        await remote.resetPassword(email);
        set({ busy: false });
        return true;
      } catch (cause) {
        set({ busy: false, error: friendlyAuthMessage(cause) });
        return false;
      }
    },

    changePassword: async (currentPassword, newPassword) => {
      set({ busy: true, error: null });
      try {
        await remote.changePassword(currentPassword, newPassword);
        set({ busy: false });
        return true;
      } catch (cause) {
        set({ busy: false, error: accountChangeMessage(cause) });
        return false;
      }
    },

    changeEmail: async (currentPassword, newEmail) => {
      set({ busy: true, error: null });
      try {
        await remote.changeEmail(currentPassword, newEmail);
        set({ busy: false });
        return true;
      } catch (cause) {
        set({ busy: false, error: accountChangeMessage(cause) });
        return false;
      }
    },

    deleteUserAccount: async (currentPassword) => {
      set({ busy: true, error: null });
      try {
        await remote.deleteUserAccount(currentPassword);
        set({
          status: 'unauthenticated',
          user: null,
          busy: false,
          needsConfirmation: false,
        });
        return true;
      } catch (cause) {
        set({ busy: false, error: accountChangeMessage(cause) });
        return false;
      }
    },

    clearError: () => set({ error: null }),
  }));
}

/* -------------------------------------------------------------------------- */
/* App-wide instance (wired to the Supabase-backed Remote)                    */
/* -------------------------------------------------------------------------- */

export const useAuthStore = createAuthStore(getRemote());
