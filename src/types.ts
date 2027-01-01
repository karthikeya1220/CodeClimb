/**
 * Shared domain types for CodeClimb.
 *
 * These types describe the shape of data the UI consumes. They are deliberately
 * independent of any transport (local fixtures, SQLite, or a future API) so the
 * data source can be swapped without touching the screens.
 */

/** Supported platform (CodeClimb is a dedicated LeetCode companion). */
export type PlatformId = 'leetcode';

export type Difficulty = 'easy' | 'medium' | 'hard';

export interface Problem {
  id: string;
  title: string;
  platform: PlatformId;
  difficulty: Difficulty;
  topics: string[];
  /** Acceptance rate in percent. */
  acceptance: number;
  estimatedMinutes: number;
  /** LeetCode premium-only problem (open access is paywalled). */
  isPaidOnly?: boolean;
}

export type ThemePreference = 'system' | 'dark' | 'light';

export interface AppSettings {
  themePreference: ThemePreference;
  /** True-black OLED sub-theme when dark mode is active. */
  oledMode: boolean;
  /** Problems the user wants to solve per day. */
  dailyGoal: number;
  /** Local adaptive daily nudge (auto-cancelled once daily goal is met). */
  smartReminderEnabled: boolean;
  /** Optional weekly scheduled rest day (0 = Sunday .. 6 = Saturday). */
  restDay: number | null;
}

/* ------------------------------------------------------------------ */
/* Authentication & server data (Task 002)                             */
/* ------------------------------------------------------------------ */

/** The signed-in user as the app sees it (never holds tokens). */
export interface AuthUser {
  id: string;
  email: string;
}

/** Server-side profile row (`public.profiles`). */
export interface Profile {
  id: string;
  displayName: string;
  dailyGoal: number;
  onboardingCompleted: boolean;
  createdAt: string;
  updatedAt: string;
}

/**
 * Whether a linked platform username has been confirmed against the platform.
 *
 * `unverified` is the only value a client may create — entering a username is
 * NOT verification. `verified` is reserved for a future server-side check.
 */
export type VerificationStatus = 'unverified' | 'verified' | 'sync_error';

/** A linked coding-platform account (`public.platform_accounts`). */
export interface PlatformAccount {
  id: string;
  userId: string;
  platform: PlatformId;
  username: string;
  verificationStatus: VerificationStatus;
  createdAt: string;
  updatedAt: string;
}

/** What a `user_goals` target measures. */
export type GoalType = 'solved_count' | 'rating' | 'stars';

/** A per-platform target the user is climbing towards (`public.user_goals`). */
export interface UserGoal {
  id: string;
  userId: string;
  platform: PlatformId;
  goalType: GoalType;
  targetValue: number;
  createdAt: string;
  updatedAt: string;
}

/** A profile/account/goals edit that could not reach the server yet. */
export type PendingOpKind =
  'profile.update' | 'account.upsert' | 'account.delete' | 'goals.replace';

export type PendingOpStatus = 'pending' | 'synced' | 'failed';

export interface PendingOp {
  id: number;
  userId: string;
  kind: PendingOpKind;
  payload: string;
  /** Server `updated_at` of the row the edit was based on; used for conflicts. */
  baseUpdatedAt: string | null;
  status: PendingOpStatus;
  /** Populated when `status === 'failed'`; surfaced in the UI, never swallowed. */
  error: string | null;
  /** Number of automatic retry attempts after failures (drives backoff). */
  attempts: number;
  /** ISO time before which the next automatic retry must wait; null = immediately. */
  nextAttemptAt: string | null;
  createdAt: string;
}
