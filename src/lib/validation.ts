import type { GoalType, PlatformId } from '@/types';

/**
 * Pure input validation for auth, onboarding and account linking.
 *
 * These are FORMAT checks — they never prove a username exists on a platform.
 * Existence/verification is a separate, server-side concern (see
 * `verification_status`), so a valid format alone never marks an account
 * verified.
 */

export type ValidationResult = { ok: true; value: string } | { ok: false; error: string };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function containsControlChars(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 32 || code === 127) {
      return true;
    }
  }
  return false;
}

export function validateEmail(raw: string): ValidationResult {
  const value = raw.trim();
  if (!value) {
    return { ok: false, error: 'Email is required.' };
  }
  if (value.length > 254 || !EMAIL_PATTERN.test(value)) {
    return { ok: false, error: 'Enter a valid email address.' };
  }
  return { ok: true, value: value.toLowerCase() };
}

export function validatePassword(raw: string): ValidationResult {
  if (!raw) {
    return { ok: false, error: 'Password is required.' };
  }
  if (raw.length < 8) {
    return { ok: false, error: 'Password must be at least 8 characters.' };
  }
  if (raw.length > 72) {
    return { ok: false, error: 'Password must be 72 characters or fewer.' };
  }
  return { ok: true, value: raw };
}

export function validatePasswordConfirmation(
  password: string,
  confirmation: string,
): ValidationResult {
  if (!confirmation) {
    return { ok: false, error: 'Confirm your password.' };
  }
  if (password !== confirmation) {
    return { ok: false, error: 'Passwords do not match.' };
  }
  return { ok: true, value: confirmation };
}

export function validateDisplayName(raw: string): ValidationResult {
  const value = raw.trim().replace(/\s+/g, ' ');
  if (!value) {
    return { ok: false, error: 'Display name is required.' };
  }
  if (value.length < 2) {
    return { ok: false, error: 'Display name must be at least 2 characters.' };
  }
  if (value.length > 50) {
    return { ok: false, error: 'Display name must be 50 characters or fewer.' };
  }
  if (containsControlChars(value)) {
    return { ok: false, error: 'Display name contains invalid characters.' };
  }
  return { ok: true, value };
}

/** Per-platform username rules (format only, never existence). */
export const USERNAME_RULES: Record<PlatformId, { pattern: RegExp; hint: string; label: string }> =
  {
    leetcode: {
      pattern: /^[A-Za-z0-9_.-]{2,30}$/,
      hint: '2-30 letters, numbers, dots, dashes or underscores',
      label: 'LeetCode username',
    },
    codeforces: {
      pattern: /^[A-Za-z0-9_-]{3,24}$/,
      hint: '3-24 letters, numbers, dashes or underscores',
      label: 'Codeforces handle',
    },
    codechef: {
      pattern: /^[A-Za-z0-9_]{3,20}$/,
      hint: '3-20 letters, numbers or underscores',
      label: 'CodeChef username',
    },
  };

export function validateUsername(platform: PlatformId, raw: string): ValidationResult {
  const value = raw.trim();
  const rule = USERNAME_RULES[platform];
  if (!value) {
    return { ok: false, error: `${rule.label} is required.` };
  }
  if (!rule.pattern.test(value)) {
    return { ok: false, error: `Invalid ${rule.label.toLowerCase()} - ${rule.hint}.` };
  }
  return { ok: true, value };
}

/** Daily problems per day; mirrors the range accepted by local settings. */
export function validateDailyGoal(value: number): ValidationResult {
  if (!Number.isFinite(value) || !Number.isInteger(value)) {
    return { ok: false, error: 'Daily target must be a whole number.' };
  }
  if (value < 1 || value > 20) {
    return { ok: false, error: 'Daily target must be between 1 and 20.' };
  }
  return { ok: true, value: String(value) };
}

const GOAL_BOUNDS: Record<GoalType, { min: number; max: number; label: string }> = {
  solved_count: { min: 1, max: 10_000, label: 'solved problems' },
  rating: { min: 800, max: 4_000, label: 'rating' },
  stars: { min: 1, max: 7, label: 'stars' },
};

export function validateGoalTarget(goalType: GoalType, value: number): ValidationResult {
  const bounds = GOAL_BOUNDS[goalType];
  if (!Number.isFinite(value) || !Number.isInteger(value)) {
    return { ok: false, error: 'Target must be a whole number.' };
  }
  if (value < bounds.min || value > bounds.max) {
    return {
      ok: false,
      error: `Target must be between ${bounds.min} and ${bounds.max} ${bounds.label}.`,
    };
  }
  return { ok: true, value: String(value) };
}

/** The milestones every new account starts with (task-specified defaults). */
export const DEFAULT_MILESTONES: readonly {
  platform: PlatformId;
  goalType: GoalType;
  targetValue: number;
  label: string;
}[] = [
  {
    platform: 'leetcode',
    goalType: 'solved_count',
    targetValue: 500,
    label: '500 solved problems',
  },
  {
    platform: 'codeforces',
    goalType: 'rating',
    targetValue: 1400,
    label: 'Specialist (1400 rating)',
  },
  { platform: 'codechef', goalType: 'stars', targetValue: 4, label: '4-star rating' },
];
