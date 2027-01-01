import type { AuthUser, PlatformAccount, Profile, UserGoal } from '@/types';
import { RemoteError, toRemoteError } from './errors';

/**
 * The seam between the app and Supabase.
 *
 * Everything the app needs from the server goes through this interface so the
 * store/hooks can be tested with fakes (no `jest.mock`, no network).
 *
 * Contract:
 *  - Reads are "cache-then-network": callers try `fetch*` and fall back to
 *    SQLite on `RemoteError.network === true`.
 *  - Writes that fail with `RemoteError.network === true` are queued as a
 *    `PendingOp` and retried when connectivity returns; anything else is a
 *    server-side rejection and must be surfaced to the user.
 */
export interface Remote {
  /* ---- Auth ---- */
  signUp(
    email: string,
    password: string,
  ): Promise<{ user: AuthUser | null; needsConfirmation: boolean }>;
  signIn(email: string, password: string): Promise<AuthUser>;
  signOut(): Promise<void>;
  resetPassword(email: string): Promise<void>;
  /** Re-authenticates with the current password, then sets a new password. */
  changePassword(currentPassword: string, newPassword: string): Promise<void>;
  /** Re-authenticates, then asks Supabase to send email-change confirmations. */
  changeEmail(currentPassword: string, newEmail: string): Promise<void>;
  /** Re-authenticates, then permanently deletes the user's own account. */
  deleteUserAccount(currentPassword: string): Promise<void>;
  getSessionUser(): Promise<AuthUser | null>;
  onAuthChange(handler: (user: AuthUser | null) => void): () => void;

  /* ---- Profile ---- */
  fetchProfile(userId: string): Promise<Profile | null>;
  upsertProfile(
    profile: Pick<Profile, 'id' | 'displayName' | 'dailyGoal' | 'onboardingCompleted'>,
  ): Promise<Profile>;

  /* ---- Accounts ---- */
  fetchAccounts(userId: string): Promise<PlatformAccount[]>;
  upsertAccount(account: {
    id?: string;
    userId: string;
    platform: string;
    username: string;
  }): Promise<PlatformAccount>;
  deleteAccount(userId: string, accountId: string): Promise<void>;

  /* ---- Goals ---- */
  fetchGoals(userId: string): Promise<UserGoal[]>;
  replaceGoals(
    userId: string,
    goals: Pick<UserGoal, 'platform' | 'goalType' | 'targetValue'>[],
  ): Promise<UserGoal[]>;
}

/**
 * Wraps any `Remote` so that every method converts thrown values into
 * `RemoteError` with an accurate `network` flag. Apply this once at the
 * composition root (and to fakes in tests that want realistic errors).
 */
export function withErrorMapping(remote: Remote): Remote {
  const wrap =
    <T extends unknown[], R>(fn: (...args: T) => Promise<R>, fallback: string) =>
    async (...args: T): Promise<R> => {
      try {
        return await fn(...args);
      } catch (cause) {
        throw toRemoteError(cause, fallback);
      }
    };

  return {
    signUp: wrap(remote.signUp, 'Could not create the account.'),
    signIn: wrap(remote.signIn, 'Could not sign in.'),
    signOut: wrap(remote.signOut, 'Could not sign out.'),
    resetPassword: wrap(remote.resetPassword, 'Could not send the reset email.'),
    changePassword: wrap(remote.changePassword, 'Could not change your password.'),
    changeEmail: wrap(remote.changeEmail, 'Could not change the email.'),
    deleteUserAccount: wrap(remote.deleteUserAccount, 'Could not delete the account.'),
    getSessionUser: wrap(remote.getSessionUser, 'Could not restore the session.'),
    onAuthChange: (handler) => remote.onAuthChange(handler),
    fetchProfile: wrap(remote.fetchProfile, 'Could not load the profile.'),
    upsertProfile: wrap(remote.upsertProfile, 'Could not save the profile.'),
    fetchAccounts: wrap(remote.fetchAccounts, 'Could not load linked accounts.'),
    upsertAccount: wrap(remote.upsertAccount, 'Could not save the linked account.'),
    deleteAccount: wrap(remote.deleteAccount, 'Could not disconnect the account.'),
    fetchGoals: wrap(remote.fetchGoals, 'Could not load goals.'),
    replaceGoals: wrap(remote.replaceGoals, 'Could not save goals.'),
  };
}

export { RemoteError };
