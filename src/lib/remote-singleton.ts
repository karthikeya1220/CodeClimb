import type { Remote } from './remote';
import { withErrorMapping } from './remote';
import { createSupabaseRemote } from './supabase-remote';

/**
 * The app-wide `Remote` instance.
 *
 * Constructed lazily so importing this module never throws when the Supabase
 * env vars are missing — the error surfaces when a method is actually called
 * (and the UI shows a "not configured" state instead of crashing).
 */
let instance: Remote | null = null;

export function getRemote(): Remote {
  if (!instance) {
    instance = withErrorMapping(createSupabaseRemote());
  }
  return instance;
}

/** Test seam: swap the implementation (fakes) before the store is imported. */
export function setRemote(remote: Remote | null): void {
  instance = remote;
}
