import 'react-native-url-polyfill/auto';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';

/**
 * Supabase configuration read from Expo public environment variables.
 *
 * `EXPO_PUBLIC_*` values are inlined into the bundle at build time, so only the
 * publishable (anon) key may be used here. Service-role keys must never appear
 * in this app — every write is authorized by Row Level Security.
 */
export function getSupabaseConfig(): { url: string; anonKey: string } | null {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    return null;
  }
  return { url, anonKey };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

let client: SupabaseClient | null = null;

/**
 * Lazily creates the singleton Supabase client so a missing configuration is
 * reported as a user-visible error instead of crashing at import time.
 *
 * Uses Supabase's recommended React Native setup: AsyncStorage for session
 * persistence (tokens never touch SQLite), token auto-refresh, and no browser
 * URL session detection.
 */
export function getSupabase(): SupabaseClient {
  if (client) {
    return client;
  }

  const config = getSupabaseConfig();
  if (!config) {
    throw new Error(
      'Supabase is not configured. Set EXPO_PUBLIC_SUPABASE_URL and ' +
        'EXPO_PUBLIC_SUPABASE_ANON_KEY in your .env file (see .env.example).',
    );
  }

  client = createClient(config.url, config.anonKey, {
    auth: {
      storage: AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  });

  // Keep tokens fresh while the app is in the foreground (Supabase's
  // recommended React Native lifecycle handling).
  AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      void client?.auth.startAutoRefresh();
    } else {
      void client?.auth.stopAutoRefresh();
    }
  });

  return client;
}
