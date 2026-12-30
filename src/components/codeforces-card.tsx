import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { RefreshCw } from 'lucide-react-native';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { PlatformBadge } from '@/components/platform-badge';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, withAlpha } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuthStore } from '@/store/auth';
import { useCodeforcesStore } from '@/store/codeforces';
import { useDataStore } from '@/store/data';

function formatSyncTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'unknown';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function CodeforcesCard({ compact = false }: { compact?: boolean }) {
  const db = useSQLiteContext();
  const theme = useTheme();
  const authUser = useAuthStore((state) => state.user);
  const accounts = useDataStore((state) => state.accounts);
  const cfAccount = accounts.find((account) => account.platform === 'codeforces');

  const snapshot = useCodeforcesStore((state) => state.snapshot);
  const status = useCodeforcesStore((state) => state.status);
  const syncing = useCodeforcesStore((state) => state.syncing);
  const fromCache = useCodeforcesStore((state) => state.fromCache);
  const error = useCodeforcesStore((state) => state.error);
  const sync = useCodeforcesStore((state) => state.sync);

  const cardStyle = [
    styles.card,
    { backgroundColor: theme.backgroundElement, borderColor: theme.border },
  ];

  if (!cfAccount) {
    return (
      <View style={cardStyle}>
        <View style={styles.header}>
          <PlatformBadge platform="codeforces" size="sm" />
          <Pressable
            onPress={() => router.push('/accounts')}
            accessibilityRole="button"
            style={({ pressed }) => [styles.actionTextBtn, pressed && styles.pressed]}
          >
            <ThemedText variant="smallBold" themeColor="accent">
              Link
            </ThemedText>
          </Pressable>
        </View>
        <ThemedText variant="small" themeColor="textMuted">
          Connect a handle to pull official ratings, contests, and solved problems.
        </ThemedText>
      </View>
    );
  }

  const handleRefresh = () => {
    if (!authUser) return;
    void sync(db, authUser.id, cfAccount.username);
  };

  const hasSnapshotForAccount =
    snapshot !== null && snapshot.handleKey === cfAccount.username.trim().toLowerCase();

  return (
    <View style={cardStyle}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <PlatformBadge platform="codeforces" size="sm" />
          <ThemedText variant="code" themeColor="textMuted" numberOfLines={1}>
            @{hasSnapshotForAccount ? snapshot.profile.handle : cfAccount.username}
          </ThemedText>
        </View>
        <Pressable
          onPress={handleRefresh}
          disabled={syncing}
          accessibilityLabel="Refresh Codeforces data"
          accessibilityRole="button"
          accessibilityState={{ disabled: syncing, busy: syncing }}
          style={({ pressed }) => [
            styles.syncBtn,
            { backgroundColor: theme.backgroundSelected, opacity: syncing ? 0.55 : 1 },
            pressed && styles.pressed,
          ]}
        >
          {syncing ? (
            <ActivityIndicator size="small" color={theme.text} />
          ) : (
            <RefreshCw size={12} color={theme.textSecondary} strokeWidth={1.75} />
          )}
          <ThemedText variant="smallBold" themeColor="textSecondary">
            {hasSnapshotForAccount ? 'Sync' : 'Fetch'}
          </ThemedText>
        </Pressable>
      </View>

      {status === 'loading' && !hasSnapshotForAccount ? (
        <View style={styles.loadingRow}>
          <ActivityIndicator size="small" color={theme.textMuted} />
          <ThemedText variant="small" themeColor="textMuted">
            Fetching profile from Codeforces…
          </ThemedText>
        </View>
      ) : null}

      {error ? (
        <View
          style={[
            styles.notice,
            {
              backgroundColor: withAlpha(theme.danger, 0.08),
              borderLeftColor: theme.danger,
            },
          ]}
          accessibilityRole="alert"
        >
          <ThemedText variant="small" style={{ color: theme.danger }}>
            {error}
          </ThemedText>
        </View>
      ) : null}

      {hasSnapshotForAccount ? (
        <>
          <View style={styles.statsGrid}>
            <Metric
              label="Rating"
              value={
                snapshot.stats.currentRating !== null ? String(snapshot.stats.currentRating) : '—'
              }
              hint={
                snapshot.stats.maxRating !== null ? `Max ${snapshot.stats.maxRating}` : 'Unrated'
              }
            />
            <Metric
              label="Solved"
              value={String(snapshot.stats.uniqueSolvedCount)}
              hint={
                snapshot.stats.submissionsTruncated
                  ? `Latest ${snapshot.stats.totalSubmissions} subs`
                  : `${snapshot.stats.acceptedSubmissions} AC`
              }
            />
            <Metric
              label="Contests"
              value={String(snapshot.stats.ratedContests)}
              hint={snapshot.stats.currentRank ?? 'Unranked'}
            />
          </View>

          <View style={[styles.footer, { borderTopColor: theme.border }]}>
            <ThemedText variant="small" themeColor="textMuted">
              Handle found · Ownership unverified{fromCache ? ' · Cached' : ''}
            </ThemedText>
            <ThemedText variant="code" themeColor="textMuted">
              {formatSyncTime(snapshot.lastSyncedAt)}
            </ThemedText>
          </View>

          {!compact ? (
            <ThemedText variant="small" themeColor="textMuted">
              Max rank: {snapshot.stats.maxRank ?? 'Unranked'} · Failed attempts:{' '}
              {snapshot.stats.failedAttempts}
              {snapshot.stats.submissionsTruncated
                ? ' · Bounded to most recent 1,000 submissions.'
                : ''}
            </ThemedText>
          ) : null}
        </>
      ) : status !== 'loading' ? (
        <ThemedText variant="small" themeColor="textMuted">
          Tap Fetch to load ratings and solved problems from the official Codeforces API.
        </ThemedText>
      ) : null}
    </View>
  );
}

function Metric({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <View style={styles.metric}>
      <ThemedText variant="label" themeColor="textMuted">
        {label}
      </ThemedText>
      <ThemedText variant="metric">{value}</ThemedText>
      <ThemedText variant="small" themeColor="textSecondary" numberOfLines={1}>
        {hint}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.lg,
    padding: 14,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    flexShrink: 1,
  },
  actionTextBtn: {
    paddingVertical: 2,
    paddingHorizontal: 6,
  },
  syncBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: Radius.xs,
    paddingVertical: 5,
    paddingHorizontal: 10,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  notice: {
    borderLeftWidth: 2,
    borderRadius: Radius.xs,
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  statsGrid: {
    flexDirection: 'row',
    gap: 12,
  },
  metric: {
    flex: 1,
    gap: 2,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
  },
  pressed: {
    opacity: 0.72,
  },
});
