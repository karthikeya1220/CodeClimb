import type { CodeChefManualStatsInput, CodeChefSnapshot } from './types';

export function normalizeCodeChefUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export type CodeChefValidationResult =
  { ok: true; value: Required<CodeChefManualStatsInput> } | { ok: false; error: string };

function parseOptionalInt(
  value: number | null | undefined,
  label: string,
  min: number,
  max: number,
): { ok: true; value: number | null } | { ok: false; error: string } {
  if (value === undefined || value === null) {
    return { ok: true, value: null };
  }
  if (!Number.isFinite(value) || !Number.isInteger(value)) {
    return { ok: false, error: `${label} must be a whole number.` };
  }
  if (value < min || value > max) {
    return { ok: false, error: `${label} must be between ${min} and ${max}.` };
  }
  return { ok: true, value };
}

export function validateCodeChefManualStats(
  input: CodeChefManualStatsInput,
): CodeChefValidationResult {
  const rating = parseOptionalInt(input.rating, 'Rating', 0, 5000);
  if (!rating.ok) return rating;

  const highestRating = parseOptionalInt(input.highestRating, 'Highest rating', 0, 5000);
  if (!highestRating.ok) return highestRating;

  const stars = parseOptionalInt(input.stars, 'Stars', 1, 7);
  if (!stars.ok) return stars;

  const globalRank = parseOptionalInt(input.globalRank, 'Global rank', 1, 5_000_000);
  if (!globalRank.ok) return globalRank;

  const countryRank = parseOptionalInt(input.countryRank, 'Country rank', 1, 5_000_000);
  if (!countryRank.ok) return countryRank;

  const totalSolved = parseOptionalInt(input.totalSolved, 'Total solved', 0, 50_000);
  if (!totalSolved.ok) return totalSolved;

  return {
    ok: true,
    value: {
      rating: rating.value,
      highestRating: highestRating.value,
      stars: stars.value,
      globalRank: globalRank.value,
      countryRank: countryRank.value,
      totalSolved: totalSolved.value,
    },
  };
}

export function buildManualCodeChefSnapshot(params: {
  username: string;
  stats: CodeChefManualStatsInput;
  nowIso?: string;
}): CodeChefSnapshot {
  const trimmed = params.username.trim();
  const validated = validateCodeChefManualStats(params.stats);
  if (!validated.ok) {
    throw new Error(validated.error);
  }
  return {
    usernameKey: normalizeCodeChefUsername(trimmed),
    username: trimmed,
    source: 'manual',
    ...validated.value,
    ownershipVerified: false,
    lastUpdatedAt: params.nowIso ?? new Date().toISOString(),
  };
}
