import type { CodeChefErrorKind } from './types';

/**
 * CodeChef data-source adapter.
 *
 * Live investigation confirmed:
 * - `https://www.codechef.com/api/ratings/all` returns HTTP 403 (`apierror`).
 * - `https://www.codechef.com/api/user/<handle>` returns HTTP 404 (HTML).
 * - `https://www.codechef.com/users/<handle>` returns HTML only (no JSON API).
 * - CodeChef's official Data API requires OAuth2 client credentials.
 *
 * CodeClimb intentionally does NOT scrape HTML or use unofficial proxies, so
 * remote sync honestly reports `unavailable` and directs users to manual entry.
 */
export class CodeChefApiError extends Error {
  readonly kind: CodeChefErrorKind;

  constructor(message: string, kind: CodeChefErrorKind) {
    super(message);
    this.name = 'CodeChefApiError';
    this.kind = kind;
  }
}

export async function fetchCodeChefProfile(username: string): Promise<never> {
  const trimmed = username.trim();
  if (!trimmed) {
    throw new CodeChefApiError('CodeChef username is required.', 'invalid_username');
  }
  throw new CodeChefApiError(
    'Automatic CodeChef sync is unavailable (no public unauthenticated JSON API). Update your stats manually instead.',
    'unavailable',
  );
}
