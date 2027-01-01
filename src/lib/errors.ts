/**
 * Error plumbing for the remote (Supabase) layer.
 *
 * Two things matter for the offline design:
 *  - `network: true` means "the request never reached the server", so the edit
 *    can be queued and retried later;
 *  - anything else is a server-side rejection that must be surfaced to the
 *    user, never silently swallowed.
 */
export class RemoteError extends Error {
  readonly network: boolean;
  readonly code: string | null;

  constructor(message: string, options: { network?: boolean; code?: string | null } = {}) {
    super(message);
    this.name = 'RemoteError';
    this.network = options.network ?? false;
    this.code = options.code ?? null;
  }
}

const NETWORK_PATTERNS = [
  'network request failed',
  'failed to fetch',
  'fetch error',
  'networkerror',
  'timed out',
  'timeout',
  'connection refused',
  'could not connect',
  'internet connection',
];

/** True when the failure clearly happened before reaching the server. */
export function isNetworkError(error: unknown): boolean {
  if (error instanceof RemoteError) {
    return error.network;
  }
  if (error instanceof TypeError) {
    return true;
  }
  // A numeric HTTP status means the server answered (e.g. 504), so it is a
  // server-side failure, not an offline one — never queue the write for it.
  const status = (error as { status?: unknown } | null)?.status;
  if (typeof status === 'number' && status > 0) {
    return false;
  }
  const message = error instanceof Error ? error.message : String(error);
  const lower = message.toLowerCase();
  return NETWORK_PATTERNS.some((pattern) => lower.includes(pattern));
}

/** Converts any thrown value into a `RemoteError`, tagging network failures. */
export function toRemoteError(cause: unknown, fallback: string): RemoteError {
  if (cause instanceof RemoteError) {
    return cause;
  }
  const message = cause instanceof Error && cause.message ? cause.message : fallback;
  return new RemoteError(message, { network: isNetworkError(cause) });
}

/** Maps Supabase Auth error codes to copy a user can act on. */
export function friendlyAuthMessage(cause: unknown): string {
  const error = cause instanceof Error ? cause : null;
  const code = (cause as { code?: string } | null)?.code ?? null;
  const message = error?.message ?? '';

  if (isNetworkError(cause)) {
    return 'Could not reach the server. Check your connection and try again.';
  }

  switch (code ?? message) {
    case 'invalid_credentials':
    case 'Invalid login credentials':
      return 'Wrong email or password.';
    case 'email_not_confirmed':
      return 'Confirm your email first, then sign in.';
    case 'user_already_exists':
    case 'User already registered':
      return 'An account with this email already exists.';
    case 'weak_password':
      return 'Choose a stronger password (at least 8 characters).';
    case 'validation_failed':
      return 'Check the highlighted fields and try again.';
    case 'overdue_signup':
      return 'Try again in a moment.';
    default:
      break;
  }

  if (/rate limit/i.test(message)) {
    return 'Too many attempts. Wait a moment and try again.';
  }
  if (/password should be/i.test(message)) {
    return 'Choose a stronger password (at least 8 characters).';
  }
  if (error && message) {
    return message;
  }
  return 'Something went wrong. Please try again.';
}
