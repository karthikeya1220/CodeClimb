import { useEffect, useState } from 'react';

import { toLocalDateKey } from '@/analytics/engine';

/**
 * Today's local date key, refreshed every minute so due-counts, goal trackers
 * and reminder scheduling roll over at midnight instead of freezing at mount
 * time. `setState` with the same key is a no-op, so idle minutes cost nothing.
 */
export function useTodayKey(): string {
  const [todayKey, setTodayKey] = useState(() => toLocalDateKey(Date.now()));

  useEffect(() => {
    const timer = setInterval(() => {
      setTodayKey((previous) => {
        const next = toLocalDateKey(Date.now());
        return next === previous ? previous : next;
      });
    }, 60_000);
    return () => clearInterval(timer);
  }, []);

  return todayKey;
}
