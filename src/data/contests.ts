import type { Contest } from '@/types';

/**
 * Integration point for the future contest feed.
 *
 * This intentionally returns an empty list: no contest API is wired up yet, and
 * this milestone does not ship a mock feed pretending to be one.
 *
 * To connect a real source later:
 *  1. fetch and normalise the schedule here,
 *  2. keep returning `Contest[]` so the Contests screen and the Home placeholder
 *     keep working unchanged,
 *  3. add a `queryKey` of `['contests', 'upcoming']` in the screen so TanStack
 *     Query can cache and refetch it.
 */
export async function fetchUpcomingContests(): Promise<Contest[]> {
  return [];
}
