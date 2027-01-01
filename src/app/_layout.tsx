import {
  InterTight_400Regular,
  InterTight_500Medium,
  InterTight_600SemiBold,
  useFonts,
} from '@expo-google-fonts/inter-tight';
import * as Notifications from 'expo-notifications';
import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider } from 'expo-router';
import { useNetworkState } from 'expo-network';
import { StatusBar } from 'expo-status-bar';
import { SQLiteProvider, useSQLiteContext } from 'expo-sqlite';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { computeLeetCodeProgress, toLocalDateKey } from '@/analytics/engine';
import { recordProgressSnapshot } from '@/analytics/snapshots';
import { maybeAutoBackup } from '@/cloud/backup';
import {
  registerBackgroundLeetCodeSync,
  unregisterBackgroundLeetCodeSync,
} from '@/background/leetcode-sync';
import { DATABASE_NAME, migrateDatabase, pruneLocalHistory } from '@/db';
import { useColorSchemePreference, useTheme } from '@/hooks/use-theme';
import { clearUserCache } from '@/offline/cache';
import { clearUserOps } from '@/offline/queue';
import { configureNotificationHandler } from '@/platforms/contests/notifications';
import { clearLeetCodeCache } from '@/platforms/leetcode/cache';
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase';
import { useAuthStore } from '@/store/auth';
import { useCatalogStore } from '@/store/catalog';
import { useDataStore } from '@/store/data';
import { useLeetCodeStore } from '@/store/leetcode';
import { useRecommendationsStore } from '@/store/recommendations';
import { useRemindersStore } from '@/store/reminders';
import { useReviewStore } from '@/store/review';
import { useSettingsStore } from '@/store/settings';
import { resetCodeClimbWidget, syncCodeClimbWidget } from '@/widgets/sync';

if (Platform.OS !== 'web') {
  configureNotificationHandler();
}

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
        <SQLiteProvider
          databaseName={DATABASE_NAME}
          onInit={migrateDatabase}
          onError={(err) => setDbError(err)}
        >
          <AppShell />
        </SQLiteProvider>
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

  const recordCatalogSolved = useCatalogStore((state) => state.recordSolved);
  const resetCatalog = useCatalogStore((state) => state.reset);

  const hydrateReminders = useRemindersStore((state) => state.hydrate);

  const loadReviews = useReviewStore((state) => state.load);
  const resetReviews = useReviewStore((state) => state.reset);
  const reviewItems = useReviewStore((state) => state.items);
  const resetRecommendations = useRecommendationsStore((state) => state.reset);

  const network = useNetworkState();
  const online = network.isConnected !== false;

  const signedIn = authStatus === 'authenticated';
  const onboardingCompleted = profile?.onboardingCompleted ?? false;

  useEffect(() => {
    void hydrate(db);
  }, [db, hydrate]);

  useEffect(() => {
    void pruneLocalHistory(db).catch(() => {
      // Retention is housekeeping; a failure must never block app start.
    });
  }, [db]);

  useEffect(() => {
    void hydrateReminders(db);
  }, [db, hydrateReminders]);

  const handledNotificationId = useRef<string | null>(null);
  useEffect(() => {
    if (Platform.OS === 'web') {
      return;
    }
    const openRoute = (response: Notifications.NotificationResponse) => {
      const notificationId = response.notification.request.identifier;
      if (handledNotificationId.current === notificationId) {
        return;
      }
      handledNotificationId.current = notificationId;
      const route = response.notification.request.content.data?.route;
      // Known in-app routes only; ignore anything else (deep-link safety).
      if (route === '/contests' || route === '/practice') {
        router.push(route);
      }
    };
    const subscription = Notifications.addNotificationResponseReceivedListener(openRoute);
    // A tap that launched the app from a cold start is not delivered to the
    // listener, so handle the last response once and clear it.
    void Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (!response) return;
        openRoute(response);
        return Notifications.clearLastNotificationResponseAsync();
      })
      .catch(() => undefined);
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    void restoreSession();
  }, [restoreSession]);

  useEffect(() => startListener(), [startListener]);

  useEffect(() => {
    if (authStatus === 'authenticated' && authUser) {
      void loadData(db, authUser.id);
      void loadReviews(db, authUser.id);
    }
  }, [authStatus, authUser, db, loadData, loadReviews]);

  // Remember the last signed-in user so sign-out cleanup can target their rows.
  const lastUserId = useRef<string | null>(null);
  useEffect(() => {
    if (authUser) {
      lastUserId.current = authUser.id;
    }
  }, [authUser]);

  // Wipe all user-scoped in-memory state and local caches on sign-out.
  useEffect(() => {
    if (authStatus === 'unauthenticated') {
      const previousUserId = lastUserId.current;
      if (previousUserId) {
        lastUserId.current = null;
        void Promise.all([
          clearUserCache(db, previousUserId),
          clearUserOps(db, previousUserId),
          clearLeetCodeCache(db, previousUserId),
        ]).catch(() => {
          // Best-effort cleanup; the user is already signed out.
        });
      }
      if (dataStatus !== 'idle') {
        resetData();
      }
      resetLeetCode();
      resetCatalog();
      resetReviews();
      resetRecommendations();
    }
  }, [
    authStatus,
    dataStatus,
    db,
    resetData,
    resetLeetCode,
    resetCatalog,
    resetReviews,
    resetRecommendations,
  ]);

  // Cache-first hydration for linked LeetCode username.
  const lcHandle = accounts.find((account) => account.platform === 'leetcode')?.username ?? null;
  useEffect(() => {
    if (signedIn && authUser && lcHandle) {
      void hydrateLeetCode(db, authUser.id, lcHandle);
    } else {
      resetLeetCode();
    }
  }, [signedIn, authUser, lcHandle, db, hydrateLeetCode, resetLeetCode]);

  // Register OS background sync while a LeetCode account is linked; also
  // unregister on unlink (signed-in but no handle), not just on sign-out.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    if (signedIn && lcHandle) {
      void registerBackgroundLeetCodeSync();
    } else {
      void unregisterBackgroundLeetCodeSync();
    }
  }, [signedIn, lcHandle]);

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

  // Accumulate locally recorded solved problems from accepted submissions.
  useEffect(() => {
    if (signedIn && authUser && lcSnapshot && lcSnapshot.recentAccepted.length > 0) {
      void recordCatalogSolved(db, authUser.id, lcSnapshot.recentAccepted);
    }
  }, [signedIn, authUser, lcSnapshot, db, recordCatalogSolved]);

  // Keep the home-screen widget in sync with due reviews and the current streak.
  useEffect(() => {
    if (!signedIn) {
      resetCodeClimbWidget();
      return;
    }
    const todayKey = toLocalDateKey(Date.now());
    const due = reviewItems.filter((item) => !item.done && item.dueDate <= todayKey).length;
    const streak = lcSnapshot
      ? (computeLeetCodeProgress({ leetcode: lcSnapshot }).activity.currentStreakDays ?? 0)
      : 0;
    syncCodeClimbWidget({ due, streak });
  }, [signedIn, reviewItems, lcSnapshot]);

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

  // Keep an existing cloud backup fresh once a day without manual taps.
  // Never creates the first backup — uploading data needs explicit consent.
  useEffect(() => {
    if (!online || !signedIn || !authUser || !isSupabaseConfigured()) return;
    const timer = setTimeout(() => {
      void maybeAutoBackup(db, authUser.id, getSupabase());
    }, 5_000);
    return () => clearTimeout(timer);
  }, [online, signedIn, authUser, db]);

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
          <Stack.Screen name="account" />
          <Stack.Screen name="problem" options={{ presentation: 'modal' }} />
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
