import type { PlatformAccount, Profile, UserGoal, VerificationStatus } from '@/types';
import { RemoteError, isNetworkError } from './errors';
import type { Remote } from './remote';
import { getSupabase } from './supabase';

/** Row shape returned by PostgREST (snake_case) → app model (camelCase). */
interface ProfileRow {
  id: string;
  display_name: string;
  daily_goal: number;
  onboarding_completed: boolean;
  created_at: string;
  updated_at: string;
}

interface AccountRow {
  id: string;
  user_id: string;
  platform: string;
  username: string;
  verification_status: VerificationStatus;
  created_at: string;
  updated_at: string;
}

interface GoalRow {
  id: string;
  user_id: string;
  platform: string;
  goal_type: string;
  target_value: number;
  created_at: string;
  updated_at: string;
}

function toProfile(row: ProfileRow): Profile {
  return {
    id: row.id,
    displayName: row.display_name,
    dailyGoal: row.daily_goal,
    onboardingCompleted: row.onboarding_completed,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toAccount(row: AccountRow): PlatformAccount {
  return {
    id: row.id,
    userId: row.user_id,
    platform: row.platform as PlatformAccount['platform'],
    username: row.username,
    verificationStatus: row.verification_status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toGoal(row: GoalRow): UserGoal {
  return {
    id: row.id,
    userId: row.user_id,
    platform: row.platform as UserGoal['platform'],
    goalType: row.goal_type as UserGoal['goalType'],
    targetValue: row.target_value,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Converts a Supabase/PostgREST error into a `RemoteError`, tagging true
 * network failures so the caller can queue the write for later.
 */
function mapError(cause: unknown, fallback: string): RemoteError {
  if (cause instanceof RemoteError) {
    return cause;
  }
  const code = (cause as { code?: string } | null)?.code ?? null;
  const message = cause instanceof Error && cause.message ? cause.message : fallback;
  return new RemoteError(message, { network: isNetworkError(cause), code });
}

/** Extracts the data from a PostgREST response, throwing a mapped error. */
function data<T>(result: { data: T | null; error: unknown }, fallback: string): T {
  if (result.error) {
    throw mapError(result.error, fallback);
  }
  if (result.data === null || result.data === undefined) {
    throw new RemoteError(fallback);
  }
  return result.data;
}

/**
 * The production `Remote`, backed by Supabase Auth + PostgREST.
 *
 * Every call is wrapped so failures become `RemoteError` with an accurate
 * `network` flag — the offline layer depends on that distinction.
 */
export function createSupabaseRemote(): Remote {
  /**
   * Supabase requires a recent sign-in for sensitive account changes. We
   * verify the current password against the signed-in email before changing
   * the password/email or deleting the account.
   */
  const reauthenticate = async (currentPassword: string): Promise<void> => {
    const sb = getSupabase();
    const { data: userData, error: userError } = await sb.auth.getUser();
    if (userError) {
      throw mapError(userError, 'Could not verify your account.');
    }
    const email = userData.user?.email;
    if (!email) {
      throw new RemoteError('Could not verify your account.');
    }
    const { error } = await sb.auth.signInWithPassword({ email, password: currentPassword });
    if (error) {
      throw mapError(error, 'Could not verify your password.');
    }
  };

  return {
    async signUp(email, password) {
      const sb = getSupabase();
      const { data: result, error } = await sb.auth.signUp({ email, password });
      if (error) {
        throw mapError(error, 'Could not create the account.');
      }
      const user = result.user;
      return {
        user: user ? { id: user.id, email: user.email ?? email } : null,
        // No session ⇒ Supabase requires email confirmation before sign-in.
        needsConfirmation: result.session === null && user !== null,
      };
    },

    async signIn(email, password) {
      const sb = getSupabase();
      const { data: result, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) {
        throw mapError(error, 'Could not sign in.');
      }
      const user = result.user;
      if (!user) {
        throw new RemoteError('Could not sign in.');
      }
      return { id: user.id, email: user.email ?? email };
    },

    async signOut() {
      const sb = getSupabase();
      const { error } = await sb.auth.signOut();
      if (error) {
        throw mapError(error, 'Could not sign out.');
      }
    },

    async resetPassword(email) {
      const sb = getSupabase();
      const { error } = await sb.auth.resetPasswordForEmail(email);
      if (error) {
        throw mapError(error, 'Could not send the reset email.');
      }
    },

    async changePassword(currentPassword, newPassword) {
      await reauthenticate(currentPassword);
      const sb = getSupabase();
      const { error } = await sb.auth.updateUser({ password: newPassword });
      if (error) {
        throw mapError(error, 'Could not change your password.');
      }
    },

    async changeEmail(currentPassword, newEmail) {
      await reauthenticate(currentPassword);
      const sb = getSupabase();
      const { error } = await sb.auth.updateUser({ email: newEmail });
      if (error) {
        throw mapError(error, 'Could not change the email.');
      }
    },

    async deleteUserAccount(currentPassword) {
      await reauthenticate(currentPassword);
      const sb = getSupabase();
      // SECURITY DEFINER RPC: deletes only auth.uid()'s own row; FK cascades
      // remove profiles, platform_accounts, and user_goals.
      const { error } = await sb.rpc('delete_own_account');
      if (error) {
        throw mapError(error, 'Could not delete the account.');
      }
      try {
        await sb.auth.signOut();
      } catch {
        // The auth row is already gone; local session cleanup is best effort.
      }
    },

    async getSessionUser() {
      const sb = getSupabase();
      const { data, error } = await sb.auth.getSession();
      if (error) {
        throw mapError(error, 'Could not restore the session.');
      }
      const user = data.session?.user;
      return user ? { id: user.id, email: user.email ?? '' } : null;
    },

    onAuthChange(handler) {
      const sb = getSupabase();
      const { data } = sb.auth.onAuthStateChange((_event, session) => {
        const user = session?.user;
        handler(user ? { id: user.id, email: user.email ?? '' } : null);
      });
      return () => {
        data.subscription.unsubscribe();
      };
    },

    async fetchProfile(userId) {
      const sb = getSupabase();
      const result = await sb
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle<ProfileRow>();
      if (result.error) {
        throw mapError(result.error, 'Could not load the profile.');
      }
      return result.data ? toProfile(result.data) : null;
    },

    async upsertProfile(profile) {
      const sb = getSupabase();
      const result = await sb
        .from('profiles')
        .upsert({
          id: profile.id,
          display_name: profile.displayName,
          daily_goal: profile.dailyGoal,
          onboarding_completed: profile.onboardingCompleted,
        })
        .select()
        .single<ProfileRow>();
      return toProfile(data(result, 'Could not save the profile.'));
    },

    async fetchAccounts(userId) {
      const sb = getSupabase();
      const result = await sb
        .from('platform_accounts')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: true })
        .returns<AccountRow[]>();
      if (result.error) {
        throw mapError(result.error, 'Could not load linked accounts.');
      }
      return (result.data ?? []).map(toAccount);
    },

    async upsertAccount(account) {
      const sb = getSupabase();
      const row = {
        ...(account.id ? { id: account.id } : {}),
        user_id: account.userId,
        platform: account.platform,
        username: account.username,
        // NEVER 'verified' from the client — the DB trigger also enforces this.
        verification_status: 'unverified' as const,
      };
      const result = await sb
        .from('platform_accounts')
        .upsert(row, { onConflict: 'user_id,platform' })
        .select()
        .single<AccountRow>();
      return toAccount(data(result, 'Could not save the linked account.'));
    },

    async deleteAccount(userId, accountId) {
      const sb = getSupabase();
      const result = await sb
        .from('platform_accounts')
        .delete()
        .eq('id', accountId)
        .eq('user_id', userId);
      if (result.error) {
        throw mapError(result.error, 'Could not disconnect the account.');
      }
    },

    async fetchGoals(userId) {
      const sb = getSupabase();
      const result = await sb
        .from('user_goals')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: true })
        .returns<GoalRow[]>();
      if (result.error) {
        throw mapError(result.error, 'Could not load goals.');
      }
      return (result.data ?? []).map(toGoal);
    },

    async replaceGoals(userId, goals) {
      const sb = getSupabase();
      // Upsert first (unique key: user_id + platform), THEN delete rows the
      // user removed. Old delete-then-insert ordering could wipe every goal
      // if the insert failed mid-flight; now a failed write leaves the
      // previous goals intact.
      if (goals.length > 0) {
        const upsert = await sb.from('user_goals').upsert(
          goals.map((goal) => ({
            user_id: userId,
            platform: goal.platform,
            goal_type: goal.goalType,
            target_value: goal.targetValue,
          })),
          { onConflict: 'user_id,platform' },
        );
        if (upsert.error) {
          throw mapError(upsert.error, 'Could not save goals.');
        }
      }

      const keep = new Set<string>(goals.map((goal) => String(goal.platform)));
      const current = await sb
        .from('user_goals')
        .select('id, platform')
        .eq('user_id', userId)
        .returns<{ id: string; platform: string }[]>();
      if (current.error) {
        throw mapError(current.error, 'Could not save goals.');
      }
      const staleIds = (current.data ?? [])
        .filter((row) => !keep.has(row.platform))
        .map((row) => row.id);
      if (staleIds.length > 0) {
        const del = await sb.from('user_goals').delete().eq('user_id', userId).in('id', staleIds);
        if (del.error) {
          throw mapError(del.error, 'Could not save goals.');
        }
      }

      const result = await sb
        .from('user_goals')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: true })
        .returns<GoalRow[]>();
      return data(result, 'Could not save goals.').map(toGoal);
    },
  };
}
