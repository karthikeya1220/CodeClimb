import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useNetworkState } from 'expo-network';
import { StatusBar } from 'expo-status-bar';
import { SQLiteProvider, useSQLiteContext } from 'expo-sqlite';
import { Suspense, useEffect, useMemo, useRef } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { DATABASE_NAME, migrateDatabase } from '@/db';
import { useColorSchemePreference, useTheme } from '@/hooks/use-theme';
import { useAuthStore } from '@/store/auth';
import { useCodeforcesStore } from '@/store/codeforces';
import { useDataStore } from '@/store/data';
import { useSettingsStore } from '@/store/settings';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export default function RootLayout() {
  const scheme = useColorSchemePreference();
  const theme = useTheme();

  const navTheme = useMemo(() => {
    const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: theme.accent,
        background: theme.background,
        card: theme.background,
        text: theme.text,
        border: theme.border,
      },
    };
  }, [scheme, theme]);

  return (
    <ThemeProvider value={navTheme}>
      <QueryClientProvider client={queryClient}>
        <Suspense fallback={<DatabaseLoading />}>
          <SQLiteProvider databaseName={DATABASE_NAME} onInit={migrateDatabase} useSuspense>
            <AppShell />
          </SQLiteProvider>
        </Suspense>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

/**
 * Auth gate + offline sync host.
 *
 * Routing is driven by `Stack.Protected` guards with complementary conditions
 * (the Expo Router SDK 58 pattern):
 *  - `(auth)`  visible while signed out;
 *  - `onboarding` visible while signed in but not yet onboarded;
 *  - `(tabs)` / `accounts` visible while signed in AND onboarded.
 * Guard *changes* handle every in-app transition (sign-in, sign-out, onboarding
 * completion) — the router falls back to the first screen whose guard passes.
 *
 * While the session is restoring (and while the first profile load runs) a
 * full-screen loader shows instead, so the login screen never flashes for a
 * returning user.
 */
function AppShell() {
  const db = useSQLiteContext();
  const theme = useTheme();
  const scheme = useColorSchemePreference();

  const hydrate = useSettingsStore((state) => state.hydrate);

  const authStatus = useAuthStore((state) => state.status);
  const authUser = useAuthStore((state) => state.user);
  const restoreSession = useAuthStore((state) => state.restoreSession);
  const startListener = useAuthStore((state) => state.startListener);

  const profile = useDataStore((state) => state.profile);
  const accounts = useDataStore((state) => state.accounts);
  const dataStatus = useDataStore((state) => state.status);
  const loadData = useDataStore((state) => state.load);
  const flushData = useDataStore((state) => state.flush);
  const resetData = useDataStore((state) => state.reset);

  const hydrateCodeforces = useCodeforcesStore((state) => state.hydrate);
  const resetCodeforces = useCodeforcesStore((state) => state.reset);

  const network = useNetworkState();
  const online = network.isConnected !== false;

  const signedIn = authStatus === 'authenticated';
  const onboardingCompleted = profile?.onboardingCompleted ?? false;

  // Settings persistence (Task 001) — unchanged.
  useEffect(() => {
    void hydrate(db);
  }, [db, hydrate]);

  // 1. Restore the persisted session once on launch.
  useEffect(() => {
    void restoreSession();
  }, [restoreSession]);

  // 2. Live auth state (sign-in/sign-out from anywhere).
  useEffect(() => startListener(), [startListener]);

  // 3. Load profile/accounts/goals (cache-then-network) when signed in.
  useEffect(() => {
    if (authStatus === 'authenticated' && authUser) {
      void loadData(db, authUser.id);
    }
  }, [authStatus, authUser, db, loadData]);

  // 4. Wipe in-memory server data on sign-out (SQLite rows stay keyed per
  //    user, so the next account can never see them).
  useEffect(() => {
    if (authStatus === 'unauthenticated' && dataStatus !== 'idle') {
      resetData();
      resetCodeforces();
    }
  }, [authStatus, dataStatus, resetData, resetCodeforces]);

  // 4b. Cache-first hydration of Codeforces snapshot for linked handle.
  const cfHandle = accounts.find((account) => account.platform === 'codeforces')?.username ?? null;
  useEffect(() => {
    if (signedIn && authUser && cfHandle) {
      void hydrateCodeforces(db, authUser.id, cfHandle);
    } else {
      resetCodeforces();
    }
  }, [signedIn, authUser, cfHandle, db, hydrateCodeforces, resetCodeforces]);

  // 5. Retry queued offline edits when connectivity returns…
  const unsyncedCount = useDataStore((state) => state.unsyncedCount);
  const wasOnline = useRef(online);
  useEffect(() => {
    if (online && !wasOnline.current && signedIn && authUser && unsyncedCount > 0) {
      void flushData(db, authUser.id);
    }
    wasOnline.current = online;
  }, [online, signedIn, authUser, unsyncedCount, db, flushData]);

  // …and once after the initial load (picks up ops queued last session).
  const flushedForUser = useRef<string | null>(null);
  useEffect(() => {
    if (signedIn && authUser && dataStatus === 'ready' && unsyncedCount > 0) {
      if (flushedForUser.current !== authUser.id) {
        flushedForUser.current = authUser.id;
        void flushData(db, authUser.id);
      }
    } else if (!signedIn) {
      flushedForUser.current = null;
    }
  }, [signedIn, authUser, dataStatus, unsyncedCount, db, flushData]);

  // Gate: session still restoring, or first profile fetch in flight (prevents
  // a returning onboarded user from flashing the onboarding screen).
  const waitingForProfile =
    signedIn && profile === null && (dataStatus === 'idle' || dataStatus === 'loading');

  if (authStatus === 'idle' || authStatus === 'restoring' || waitingForProfile) {
    return (
      <>
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        <View style={[styles.loading, { backgroundColor: theme.background }]}>
          <ActivityIndicator color={theme.accent} />
        </View>
      </>
    );
  }

  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>

        <Stack.Protected guard={signedIn && !onboardingCompleted}>
          <Stack.Screen name="onboarding" />
        </Stack.Protected>

        <Stack.Protected guard={signedIn && onboardingCompleted}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="accounts" />
        </Stack.Protected>
      </Stack>
    </>
  );
}

function DatabaseLoading() {
  const theme = useTheme();

  return (
    <View style={[styles.loading, { backgroundColor: theme.background }]}>
      <ActivityIndicator color={theme.accent} />
    </View>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
