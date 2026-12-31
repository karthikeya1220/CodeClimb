import {
  InterTight_400Regular,
  InterTight_500Medium,
  InterTight_600SemiBold,
  useFonts,
} from '@expo-google-fonts/inter-tight';
import * as Notifications from 'expo-notifications';
import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider } from 'expo-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useNetworkState } from 'expo-network';
import { StatusBar } from 'expo-status-bar';
import { SQLiteProvider, useSQLiteContext } from 'expo-sqlite';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { recordProgressSnapshot } from '@/analytics/snapshots';
import { DATABASE_NAME, migrateDatabase } from '@/db';
import { useColorSchemePreference, useTheme } from '@/hooks/use-theme';
import { configureNotificationHandler } from '@/platforms/contests/notifications';
import { useAuthStore } from '@/store/auth';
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
  const [fontsLoaded] = useFonts({
    InterTight_400Regular,
    InterTight_500Medium,
    InterTight_600SemiBold,
  });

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

  if (!fontsLoaded) {
    return (
      <View style={[styles.loading, { backgroundColor: theme.background }]}>
        <ActivityIndicator color={theme.accent} />
      </View>
    );
  }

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
    <GestureHandlerRootView style={styles.root}>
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
    </GestureHandlerRootView>
  );
}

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

  const hydrateLeetCode = useLeetCodeStore((state) => state.hydrate);
  const resetLeetCode = useLeetCodeStore((state) => state.reset);
  const lcSnapshot = useLeetCodeStore((state) => state.snapshot);
  const lcFromCache = useLeetCodeStore((state) => state.fromCache);

  const hydrateReminders = useRemindersStore((state) => state.hydrate);

  const network = useNetworkState();
  const online = network.isConnected !== false;

  const signedIn = authStatus === 'authenticated';
  const onboardingCompleted = profile?.onboardingCompleted ?? false;

  useEffect(() => {
    void hydrate(db);
  }, [db, hydrate]);

  useEffect(() => {
    void hydrateReminders(db);
  }, [db, hydrateReminders]);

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

  useEffect(() => {
    void restoreSession();
  }, [restoreSession]);

  useEffect(() => startListener(), [startListener]);

  useEffect(() => {
    if (authStatus === 'authenticated' && authUser) {
      void loadData(db, authUser.id);
    }
  }, [authStatus, authUser, db, loadData]);

  // Wipe all user-scoped in-memory state unconditionally on sign-out.
  useEffect(() => {
    if (authStatus === 'unauthenticated') {
      if (dataStatus !== 'idle') {
        resetData();
      }
      resetLeetCode();
    }
  }, [authStatus, dataStatus, resetData, resetLeetCode]);

  // Cache-first hydration for linked LeetCode username.
  const lcHandle = accounts.find((account) => account.platform === 'leetcode')?.username ?? null;
  useEffect(() => {
    if (signedIn && authUser && lcHandle) {
      void hydrateLeetCode(db, authUser.id, lcHandle);
    } else {
      resetLeetCode();
    }
  }, [signedIn, authUser, lcHandle, db, hydrateLeetCode, resetLeetCode]);

  // Record a daily local snapshot only after a fresh live LeetCode sync.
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

  const unsyncedCount = useDataStore((state) => state.unsyncedCount);
  const wasOnline = useRef(online);
  useEffect(() => {
    if (online && !wasOnline.current && signedIn && authUser && unsyncedCount > 0) {
      void flushData(db, authUser.id);
    }
    wasOnline.current = online;
  }, [online, signedIn, authUser, unsyncedCount, db, flushData]);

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
          <Stack.Screen name="focus" options={{ presentation: 'fullScreenModal' }} />
        </Stack.Protected>
      </Stack>
    </>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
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
    fontWeight: '600',
  },
  dbErrorText: {
    fontSize: 14,
    textAlign: 'center',
  },
});
