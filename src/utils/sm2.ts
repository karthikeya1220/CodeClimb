import { toLocalDateKey } from '@/analytics/engine';

/**
 * SM-2 spaced-repetition recall ratings:
 * - `0` (Again): forgot completely — reset repetitions, review tomorrow.
 * - `2` (Snoozed): skipped a due review — counts as a lapse, not a free pass.
 * - `3` (Hard): recalled with serious effort — short interval bump.
 * - `4` (Good): recalled cleanly — standard interval progression.
 * - `5` (Easy): effortless recall — boosted interval & ease factor.
 */
export type Sm2Quality = 0 | 2 | 3 | 4 | 5;

export interface Sm2State {
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
}

export interface Sm2Result extends Sm2State {
  dueDate: string;
  lastReviewedAt: string;
}

export const DEFAULT_SM2_STATE: Sm2State = {
  easeFactor: 2.5,
  intervalDays: 1,
  repetitions: 0,
};

/**
 * Pure deterministic SM-2 scheduler.
 * Never returns an ease factor below 1.3 or an interval below 1 day.
 */
export function computeSm2(
  current: Partial<Sm2State>,
  quality: Sm2Quality,
  nowMs = Date.now(),
): Sm2Result {
  const prevEase = Number.isFinite(current.easeFactor) ? Math.max(1.3, current.easeFactor!) : 2.5;
  const prevInterval =
    Number.isFinite(current.intervalDays) && current.intervalDays! >= 1
      ? Math.round(current.intervalDays!)
      : 1;
  const prevReps =
    Number.isFinite(current.repetitions) && current.repetitions! >= 0
      ? Math.round(current.repetitions!)
      : 0;

  let repetitions = prevReps;
  let intervalDays = prevInterval;
  let easeFactor = prevEase;

  if (quality < 3) {
    // Forgot — reset chain, schedule for tomorrow.
    repetitions = 0;
    intervalDays = 1;
  } else {
    if (repetitions === 0) {
      intervalDays = quality === 5 ? 4 : quality === 4 ? 1 : 1;
    } else if (repetitions === 1) {
      intervalDays = quality === 5 ? 8 : quality === 4 ? 6 : 3;
    } else {
      const bonus = quality === 5 ? 1.3 : quality === 3 ? 0.85 : 1.0;
      intervalDays = Math.max(prevInterval + 1, Math.round(prevInterval * easeFactor * bonus));
    }
    repetitions += 1;
  }

  // Standard SM-2 ease update clamped at 1.3.
  const delta = 0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02);
  easeFactor = Math.max(1.3, Math.round((easeFactor + delta) * 100) / 100);

  const dueDate = toLocalDateKey(nowMs + intervalDays * 86_400_000);
  const lastReviewedAt = new Date(nowMs).toISOString();

  return { easeFactor, intervalDays, repetitions, dueDate, lastReviewedAt };
}

/** Human-readable interval preview for recall buttons. */
export function previewIntervalLabel(current: Partial<Sm2State>, quality: Sm2Quality): string {
  const { intervalDays } = computeSm2(current, quality, 0);
  if (intervalDays === 1) return '1d';
  if (intervalDays < 30) return `${intervalDays}d`;
  const months = Math.round((intervalDays / 30) * 10) / 10;
  return `${months}mo`;
}
