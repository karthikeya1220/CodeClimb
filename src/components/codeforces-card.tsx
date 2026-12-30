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
  if (Number.isNaN(date.getTime())) {
    return 'unknown';
  }
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Reusable live Codeforces card used on Home and Profile.
 *
 * Clearly distinguishes:
 * - Handle found via official Codeforces `user.info` (existence only),
 * - Ownership status (`unverified` until a server-side challenge is proven),
 * - Unique solved problems vs. accepted/total submissions,
 * - Partial history when submission fetch hits the page limit.
 */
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
            style={({ pressed }) => [styles.linkButton, pressed && styles.pressed]}
          >
            <ThemedText variant="smallBold" themeColor="accent">
              Link handle
            </ThemedText>
          </Pressable>
        </View>
        <ThemedText variant="small" themeColor="textSecondary">
          Link your Codeforces handle to fetch your public profile, ratings, and solved problems.
        </ThemedText>
      </View>
    );
  }

  const handleRefresh = () => {
    if (!authUser) {
      return;
    }
    void sync(db, authUser.id, cfAccount.username);
  };

  const hasSnapshotForAccount =
    snapshot !== null && snapshot.handleKey === cfAccount.username.trim().toLowerCase();

  return (
    <View style={cardStyle}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <PlatformBadge platform="codeforces" size="sm" />
          <ThemedText variant="smallBold">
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
            styles.refreshBtn,
            { backgroundColor: theme.backgroundSelected, opacity: syncing ? 0.6 : 1 },
            pressed && styles.pressed,
          ]}
        >
          {syncing ? (
            <ActivityIndicator size="small" color={theme.accent} />
          ) : (
            <RefreshCw size={14} color={theme.text} strokeWidth={2.25} />
          )}
          <ThemedText variant="smallBold">{hasSnapshotForAccount ? 'Refresh' : 'Sync'}</ThemedText>
        </Pressable>
      </View>

      {status === 'loading' && !hasSnapshotForAccount ? (
        <View style={styles.loadingRow}>
          <ActivityIndicator size="small" color={theme.accent} />
          <ThemedText variant="small" themeColor="textSecondary">
            Fetching profile & syncing from Codeforces…
          </ThemedText>
        </View>
      ) : null}

      {error ? (
        <View
          style={[
            styles.notice,
            { backgroundColor: withAlpha(theme.danger, 0.12), borderColor: theme.danger },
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
          <View style={styles.metaRow}>
            <View
              style={[
                styles.pill,
                { backgroundColor: withAlpha(theme.accent, 0.14), borderColor: theme.accent },
              ]}
            >
              <ThemedText variant="smallBold" style={{ color: theme.accent }}>
                Handle found
              </ThemedText>
            </View>
            <View
              style={[
                styles.pill,
                { backgroundColor: withAlpha(theme.textMuted, 0.12), borderColor: theme.border },
              ]}
            >
              <ThemedText variant="smallBold" themeColor="textMuted">
                Ownership unverified
              </ThemedText>
            </View>
            {fromCache ? (
              <ThemedText variant="small" themeColor="warning">
                Cached
              </ThemedText>
            ) : null}
            <ThemedText variant="small" themeColor="textMuted">
              Synced {formatSyncTime(snapshot.lastSyncedAt)}
            </ThemedText>
          </View>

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
                  ? `${snapshot.stats.acceptedSubmissions} AC (latest ${snapshot.stats.totalSubmissions})`
                  : `${snapshot.stats.acceptedSubmissions} AC / ${snapshot.stats.totalSubmissions} subs`
              }
            />
            <Metric
              label="Contests"
              value={String(snapshot.stats.ratedContests)}
              hint={snapshot.stats.currentRank ?? 'Unranked'}
            />
          </View>

          {!compact ? (
            <ThemedText variant="small" themeColor="textMuted">
              Max rank: {snapshot.stats.maxRank ?? 'Unranked'} · Failed attempts:{' '}
              {snapshot.stats.failedAttempts}
              {snapshot.stats.submissionsTruncated
                ? ' · Showing most recent 1,000 submissions.'
                : ''}
            </ThemedText>
          ) : null}
        </>
      ) : status !== 'loading' ? (
        <ThemedText variant="small" themeColor="textSecondary">
          Tap Sync to look up this handle on the official Codeforces API and load your public rating
          and submissions.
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
      <ThemedText variant="subtitle">{value}</ThemedText>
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
    padding: Spacing.three,
    gap: Spacing.two,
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
  linkButton: {
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.two,
  },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    borderRadius: Radius.pill,
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.two + 2,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  notice: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.sm,
    paddingVertical: Spacing.one + 2,
    paddingHorizontal: Spacing.two,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.two,
  },
  pill: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.pill,
    paddingVertical: 2,
    paddingHorizontal: Spacing.two,
  },
  statsGrid: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  metric: {
    flex: 1,
    gap: 2,
  },
  pressed: {
    opacity: 0.7,
  },
});
