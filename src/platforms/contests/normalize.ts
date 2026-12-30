import type { ContestItem, ContestPhase } from './types';

export const MAX_PAST_CONTESTS_PER_PLATFORM = 20;

const ALLOWED_CONTEST_HOSTS: Record<string, string[]> = {
  codeforces: ['codeforces.com'],
  leetcode: ['leetcode.com'],
  codechef: ['www.codechef.com', 'codechef.com'],
};

/** Validates that a contest URL is HTTPS and points to the expected platform host. */
export function isSafeContestUrl(platform: string, url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return false;
    const allowed = ALLOWED_CONTEST_HOSTS[platform] ?? [];
    return allowed.includes(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/** Classifies a contest strictly from its UTC timestamps and `nowMs`. */
export function classifyContestPhase(
  startAtUtc: string,
  endAtUtc: string,
  nowMs: number,
): ContestPhase | null {
  const startMs = Date.parse(startAtUtc);
  const endMs = Date.parse(endAtUtc);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return null;
  }
  if (nowMs < startMs) return 'upcoming';
  if (nowMs < endMs) return 'ongoing';
  return 'past';
}

/** Deduplicates contests by `${platform}:${id}` keeping the newest `fetchedAt`. */
export function deduplicateContests(items: ContestItem[]): ContestItem[] {
  const map = new Map<string, ContestItem>();
  for (const item of items) {
    const key = `${item.platform}:${item.id}`;
    const existing = map.get(key);
    if (!existing || item.fetchedAt > existing.fetchedAt) {
      map.set(key, item);
    }
  }
  return [...map.values()];
}

/** Sorts upcoming/ongoing ascending by start time, and past descending (most recent first). */
export function sortContestsForPhase(items: ContestItem[], phase: ContestPhase): ContestItem[] {
  return [...items].sort((a, b) => {
    const aMs = Date.parse(a.startAtUtc);
    const bMs = Date.parse(b.startAtUtc);
    return phase === 'past' ? bMs - aMs : aMs - bMs;
  });
}

/**
 * Formats remaining time until `targetMs` relative to `nowMs`.
 * Always non-negative and finite; returns `null` when timestamps are invalid.
 */
export function formatCountdown(targetMs: number, nowMs: number): string | null {
  if (!Number.isFinite(targetMs) || !Number.isFinite(nowMs)) {
    return null;
  }
  const diffSec = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  const days = Math.floor(diffSec / 86_400);
  const hours = Math.floor((diffSec % 86_400) / 3_600);
  const minutes = Math.floor((diffSec % 3_600) / 60);
  const seconds = diffSec % 60;

  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
  return `${minutes}m ${seconds}s`;
}

/** Formats duration in seconds cleanly (`2h 00m`, `1h 30m`, `45m`). */
export function formatDuration(durationSeconds: number): string {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return '—';
  }
  const totalMinutes = Math.round(durationSeconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes}m`;
  return `${hours}h ${String(minutes).padStart(2, '0')}m`;
}

/**
 * Retains all upcoming & ongoing contests and caps past contests to the most
 * recent `maxPast` entries so mobile payloads stay small.
 */
export function trimContestHistory(
  items: ContestItem[],
  nowMs: number,
  maxPast = MAX_PAST_CONTESTS_PER_PLATFORM,
): ContestItem[] {
  const deduped = deduplicateContests(items);
  const active: ContestItem[] = [];
  const past: ContestItem[] = [];

  for (const item of deduped) {
    const phase = classifyContestPhase(item.startAtUtc, item.endAtUtc, nowMs);
    if (!phase) continue;
    if (phase === 'past') past.push(item);
    else active.push(item);
  }

  return [...active, ...sortContestsForPhase(past, 'past').slice(0, maxPast)];
}
