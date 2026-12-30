import * as Notifications from 'expo-notifications';
import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider } from 'expo-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useNetworkState } from 'expo-network';
import { StatusBar } from 'expo-status-bar';
import { SQLiteProvider, useSQLiteContext } from 'expo-sqlite';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';

import { recordProgressSnapshot } from '@/analytics/snapshots';
import { DATABASE_NAME, migrateDatabase } from '@/db';
import { useColorSchemePreference, useTheme } from '@/hooks/use-theme';
import { configureNotificationHandler } from '@/platforms/contests/notifications';
import { useAuthStore } from '@/store/auth';
import { useCodeChefStore } from '@/store/codechef';
import { useCodeforcesStore } from '@/store/codeforces';
import { useDataStore } from '@/store/data';
import { useLeetCodeStore } from '@/store/leetcode';
import { useRemindersStore } from '@/store/reminders';
import { useSettingsStore } from '@/store/settings';

if (Platform.OS !== 'web') {
  configureNotificationHandler();
}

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
  const [dbError, setDbError] = useState<Error | null>(null);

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

  if (dbError) {
    return (
      <ThemeProvider value={navTheme}>
        <View style={[styles.loading, styles.dbError, { backgroundColor: theme.background }]}>
          <Text style={[styles.dbErrorTitle, { color: theme.text }]}>Database already open</Text>
          <Text style={[styles.dbErrorText, { color: theme.textSecondary }]}>
            {Platform.OS === 'web'
              ? 'Close any other open CodeClimb browser tabs and reload this page.'
              : dbError.message}
          </Text>
        </View>
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider value={navTheme}>
      <QueryClientProvider client={queryClient}>
        <SQLiteProvider
          databaseName={DATABASE_NAME}
          onInit={migrateDatabase}
          onError={(err) => setDbError(err)}
        >
          <AppShell />
        </SQLiteProvider>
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

  const hydrateLeetCode = useLeetCodeStore((state) => state.hydrate);
  const resetLeetCode = useLeetCodeStore((state) => state.reset);

  const hydrateCodeChef = useCodeChefStore((state) => state.hydrate);
  const resetCodeChef = useCodeChefStore((state) => state.reset);

  const cfSnapshot = useCodeforcesStore((state) => state.snapshot);
  const cfFromCache = useCodeforcesStore((state) => state.fromCache);
  const lcSnapshot = useLeetCodeStore((state) => state.snapshot);
  const lcFromCache = useLeetCodeStore((state) => state.fromCache);
  const ccSnapshot = useCodeChefStore((state) => state.snapshot);
  const ccFromCache = useCodeChefStore((state) => state.fromCache);

  const hydrateReminders = useRemindersStore((state) => state.hydrate);

  const network = useNetworkState();
  const online = network.isConnected !== false;

  const signedIn = authStatus === 'authenticated';
  const onboardingCompleted = profile?.onboardingCompleted ?? false;

  // Settings persistence (Task 001) — unchanged.
  useEffect(() => {
    void hydrate(db);
  }, [db, hydrate]);

  // Reconcile persisted local contest reminders with OS on launch.
  useEffect(() => {
    void hydrateReminders(db);
  }, [db, hydrateReminders]);

  // Open Contests tab when user taps a local contest reminder notification.
  useEffect(() => {
    if (Platform.OS === 'web') {
      return;
    }
    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      const route = response.notification.request.content.data?.route;
      if (route === '/contests') {
        router.push('/contests');
      }
    });
    return () => subscription.remove();
  }, []);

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
    if (authStatus === 'unauthenticated') {
      if (dataStatus !== 'idle') {
        resetData();
      }
      resetCodeforces();
      resetLeetCode();
      resetCodeChef();
    }
  }, [authStatus, dataStatus, resetData, resetCodeforces, resetLeetCode, resetCodeChef]);

  // 4b. Cache-first hydration of Codeforces snapshot for linked handle.
  const cfHandle = accounts.find((account) => account.platform === 'codeforces')?.username ?? null;
  useEffect(() => {
    if (signedIn && authUser && cfHandle) {
      void hydrateCodeforces(db, authUser.id, cfHandle);
    } else {
      resetCodeforces();
    }
  }, [signedIn, authUser, cfHandle, db, hydrateCodeforces, resetCodeforces]);

  // 4c. Cache-first hydration of LeetCode snapshot for linked username.
  const lcHandle = accounts.find((account) => account.platform === 'leetcode')?.username ?? null;
  useEffect(() => {
    if (signedIn && authUser && lcHandle) {
      void hydrateLeetCode(db, authUser.id, lcHandle);
    } else {
      resetLeetCode();
    }
  }, [signedIn, authUser, lcHandle, db, hydrateLeetCode, resetLeetCode]);

  // 4d. Cache-first hydration of CodeChef manual stats for linked username.
  const ccHandle = accounts.find((account) => account.platform === 'codechef')?.username ?? null;
  useEffect(() => {
    if (signedIn && authUser && ccHandle) {
      void hydrateCodeChef(db, authUser.id, ccHandle);
    } else {
      resetCodeChef();
    }
  }, [signedIn, authUser, ccHandle, db, hydrateCodeChef, resetCodeChef]);

  // 4e. Record daily local progress snapshots after successful live syncs / manual saves.
  useEffect(() => {
    if (signedIn && authUser && cfSnapshot && !cfFromCache) {
      void recordProgressSnapshot(db, authUser.id, 'codeforces', {
        totalSolved: cfSnapshot.stats.uniqueSolvedCount,
        rating: cfSnapshot.stats.currentRating,
        contests: cfSnapshot.stats.ratedContests,
      });
    }
  }, [signedIn, authUser, cfSnapshot, cfFromCache, db]);

  useEffect(() => {
    if (signedIn && authUser && lcSnapshot && !lcFromCache) {
      void recordProgressSnapshot(db, authUser.id, 'leetcode', {
        totalSolved: lcSnapshot.solved.total,
        rating: lcSnapshot.contest.rating,
        contests: lcSnapshot.contest.attendedContestsCount,
        easy: lcSnapshot.solved.easy,
        medium: lcSnapshot.solved.medium,
        hard: lcSnapshot.solved.hard,
      });
    }
  }, [signedIn, authUser, lcSnapshot, lcFromCache, db]);

  useEffect(() => {
    if (signedIn && authUser && ccSnapshot && !ccFromCache) {
      void recordProgressSnapshot(db, authUser.id, 'codechef', {
        totalSolved: ccSnapshot.totalSolved,
        rating: ccSnapshot.rating,
        contests: null,
      });
    }
  }, [signedIn, authUser, ccSnapshot, ccFromCache, db]);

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
          <Stack.Screen name="analytics" />
        </Stack.Protected>
      </Stack>
    </>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dbError: {
    padding: 24,
    gap: 8,
  },
  dbErrorTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  dbErrorText: {
    fontSize: 14,
    textAlign: 'center',
  },
});
