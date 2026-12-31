import type { PlatformConnection } from '@/types';

/**
 * SAMPLE DATA — retained only as a minimal shape reference.
 * Real identity and LeetCode account data come from Supabase Auth + SQLite.
 */
export const PROFILE_FIXTURE = {
  displayName: 'Climber',
  handle: 'climber',
  memberSince: '2026',
  longestStreak: 0,
  totalSolved: 0,
  connections: [
    { platform: 'leetcode', handle: null, connected: false },
  ] satisfies PlatformConnection[],
};
