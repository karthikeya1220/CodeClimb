import type { PlatformConnection } from '@/types';

/**
 * SAMPLE DATA — used only to render the Profile screen.
 *
 * `connected: false` is the real placeholder state: no platform credentials
 * are stored and no platform API is called anywhere in this milestone.
 */
export const PROFILE_FIXTURE = {
  displayName: 'Arjun Mehta',
  handle: 'arjunm',
  memberSince: 'August 2025',
  longestStreak: 31,
  totalSolved: 428,
  connections: [
    { platform: 'leetcode', handle: null, connected: false },
    { platform: 'codeforces', handle: null, connected: false },
    { platform: 'codechef', handle: null, connected: false },
  ] satisfies PlatformConnection[],
};
