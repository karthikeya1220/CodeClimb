import { RemoteError } from '@/lib/errors';
import type { Remote } from '@/lib/remote';
import type { AuthUser, PlatformAccount, Profile, UserGoal } from '@/types';

/**
 * In-memory `Remote` used by store tests. Mirrors the Supabase behaviour the
 * app relies on: unique (user_id, platform) for accounts, `updated_at`
 * stamping, RLS-style per-user isolation, and switchable network failures so
 * the offline queue can be exercised.
 */
export interface FakeRemote extends Remote {
  /** Flip to make every network call fail like a dropped connection. */
  offline: boolean;
  /** Rows, exposed for assertions. */
  _profiles: Map<string, Profile>;
  _accounts: Map<string, PlatformAccount[]>;
  _goals: Map<string, UserGoal[]>;
  /** Call counters. */
  _calls: {
    signIn: number;
    signUp: number;
    signOut: number;
    resetPassword: number;
    changePassword: number;
    changeEmail: number;
    deleteUserAccount: number;
  };
}

let idCounter = 0;
function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${idCounter}`;
}

function networkDown(): RemoteError {
  return new RemoteError('Network request failed', { network: true });
}

export function createFakeRemote(options: { user?: AuthUser | null } = {}): FakeRemote {
  const profiles = new Map<string, Profile>();
  const accounts = new Map<string, PlatformAccount[]>();
  const goals = new Map<string, UserGoal[]>();
  let currentSession = options.user ?? null;
  const authHandlers: ((user: AuthUser | null) => void)[] = [];

  const remote: FakeRemote = {
    offline: false,
    _profiles: profiles,
    _accounts: accounts,
    _goals: goals,
    _calls: {
      signIn: 0,
      signUp: 0,
      signOut: 0,
      resetPassword: 0,
      changePassword: 0,
      changeEmail: 0,
      deleteUserAccount: 0,
    },

    async signUp(email) {
      remote._calls.signUp += 1;
      if (remote.offline) {
        throw networkDown();
      }
      const user = { id: nextId('user'), email };
      // Supabase default: email confirmation required ⇒ no session yet.
      return { user, needsConfirmation: true };
    },

    async signIn(email) {
      remote._calls.signIn += 1;
      if (remote.offline) {
        throw networkDown();
      }
      if (email === 'blocked@example.com') {
        throw new RemoteError('Invalid login credentials', { code: 'invalid_credentials' });
      }
      const user = { id: currentSession?.id ?? nextId('user'), email };
      currentSession = user;
      authHandlers.forEach((handler) => handler(user));
      return user;
    },

    async signOut() {
      remote._calls.signOut += 1;
      if (remote.offline) {
        throw networkDown();
      }
      currentSession = null;
      authHandlers.forEach((handler) => handler(null));
    },

    async resetPassword(email) {
      remote._calls.resetPassword += 1;
      if (remote.offline) {
        throw networkDown();
      }
      if (email === 'missing@example.com') {
        throw new RemoteError('User not found', { code: 'user_not_found' });
      }
    },

    async changePassword(currentPassword) {
      remote._calls.changePassword += 1;
      if (remote.offline) {
        throw networkDown();
      }
      if (currentPassword === 'wrong-password') {
        throw new RemoteError('Invalid login credentials', { code: 'invalid_credentials' });
      }
    },

    async changeEmail(currentPassword) {
      remote._calls.changeEmail += 1;
      if (remote.offline) {
        throw networkDown();
      }
      if (currentPassword === 'wrong-password') {
        throw new RemoteError('Invalid login credentials', { code: 'invalid_credentials' });
      }
    },

    async deleteUserAccount(currentPassword) {
      remote._calls.deleteUserAccount += 1;
      if (remote.offline) {
        throw networkDown();
      }
      if (currentPassword === 'wrong-password') {
        throw new RemoteError('Invalid login credentials', { code: 'invalid_credentials' });
      }
      const userId = currentSession?.id;
      if (userId) {
        profiles.delete(userId);
        accounts.delete(userId);
        goals.delete(userId);
      }
      currentSession = null;
      authHandlers.forEach((handler) => handler(null));
    },

    async getSessionUser() {
      if (remote.offline) {
        throw networkDown();
      }
      return currentSession;
    },

    onAuthChange(handler) {
      authHandlers.push(handler);
      return () => {
        const index = authHandlers.indexOf(handler);
        if (index >= 0) {
          authHandlers.splice(index, 1);
        }
      };
    },

    async fetchProfile(userId) {
      if (remote.offline) {
        throw networkDown();
      }
      return profiles.get(userId) ?? null;
    },

    async upsertProfile(input) {
      if (remote.offline) {
        throw networkDown();
      }
      const existing = profiles.get(input.id);
      const saved: Profile = {
        id: input.id,
        displayName: input.displayName,
        dailyGoal: input.dailyGoal,
        onboardingCompleted: input.onboardingCompleted,
        createdAt: existing?.createdAt ?? nowIso(),
        // Strictly newer than any previous stamp (never equal).
        updatedAt: new Date(Date.now() + 1000).toISOString(),
      };
      profiles.set(input.id, saved);
      return saved;
    },

    async fetchAccounts(userId) {
      if (remote.offline) {
        throw networkDown();
      }
      return accounts.get(userId) ?? [];
    },

    async upsertAccount(input) {
      if (remote.offline) {
        throw networkDown();
      }
      const list = accounts.get(input.userId) ?? [];
      const byPlatform = list.find((account) => account.platform === input.platform);
      // Unique (user_id, platform): editing via upsert replaces the row.
      const target =
        (input.id ? list.find((account) => account.id === input.id) : undefined) ?? byPlatform;
      const saved: PlatformAccount = {
        id: target?.id ?? nextId('acct'),
        userId: input.userId,
        platform: input.platform as PlatformAccount['platform'],
        username: input.username,
        // Clients may only ever produce 'unverified'.
        verificationStatus: 'unverified',
        createdAt: target?.createdAt ?? nowIso(),
        updatedAt: new Date(Date.now() + 1000).toISOString(),
      };
      const next = target
        ? list.map((account) => (account.id === target.id ? saved : account))
        : [...list, saved];
      accounts.set(input.userId, next);
      return saved;
    },

    async deleteAccount(userId, accountId) {
      if (remote.offline) {
        throw networkDown();
      }
      const list = accounts.get(userId) ?? [];
      accounts.set(
        userId,
        list.filter((account) => account.id !== accountId),
      );
    },

    async fetchGoals(userId) {
      if (remote.offline) {
        throw networkDown();
      }
      return goals.get(userId) ?? [];
    },

    async replaceGoals(userId, input) {
      if (remote.offline) {
        throw networkDown();
      }
      const saved: UserGoal[] = input.map((goal) => ({
        id: nextId('goal'),
        userId,
        platform: goal.platform,
        goalType: goal.goalType,
        targetValue: goal.targetValue,
        createdAt: nowIso(),
        updatedAt: new Date(Date.now() + 1000).toISOString(),
      }));
      goals.set(userId, saved);
      return saved;
    },
  };

  return remote;
}

function nowIso(): string {
  return new Date().toISOString();
}
