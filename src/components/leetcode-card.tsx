import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { RefreshCw } from 'lucide-react-native';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { PlatformBadge } from '@/components/platform-badge';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, withAlpha } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { normalizeLeetCodeUsername } from '@/platforms/leetcode/normalize';
import { useAuthStore } from '@/store/auth';
import { useDataStore } from '@/store/data';
import { useLeetCodeStore } from '@/store/leetcode';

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

export function LeetCodeCard({ compact = false }: { compact?: boolean }) {
  const db = useSQLiteContext();
  const theme = useTheme();
  const authUser = useAuthStore((state) => state.user);
  const accounts = useDataStore((state) => state.accounts);
  const lcAccount = accounts.find((account) => account.platform === 'leetcode');

  const snapshot = useLeetCodeStore((state) => state.snapshot);
  const status = useLeetCodeStore((state) => state.status);
  const syncing = useLeetCodeStore((state) => state.syncing);
  const fromCache = useLeetCodeStore((state) => state.fromCache);
  const error = useLeetCodeStore((state) => state.error);
  const sync = useLeetCodeStore((state) => state.sync);

  const cardStyle = [
    styles.card,
    { backgroundColor: theme.backgroundElement, borderColor: theme.border },
  ];

  if (!lcAccount) {
    return (
      <View style={cardStyle}>
        <View style={styles.header}>
          <PlatformBadge platform="leetcode" size="sm" />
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
          Connect a username to view solved counts, contest rating, and recent accepted problems.
        </ThemedText>
      </View>
    );
  }

  const handleRefresh = () => {
    if (!authUser) return;
    void sync(db, authUser.id, lcAccount.username);
  };

  const hasSnapshotForAccount =
    snapshot !== null && snapshot.usernameKey === normalizeLeetCodeUsername(lcAccount.username);

  return (
    <View style={cardStyle}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <PlatformBadge platform="leetcode" size="sm" />
          <ThemedText variant="code" themeColor="textMuted" numberOfLines={1}>
            @{hasSnapshotForAccount ? snapshot.username : lcAccount.username}
          </ThemedText>
        </View>
        <Pressable
          onPress={handleRefresh}
          disabled={syncing}
          accessibilityLabel="Refresh LeetCode data"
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
            Fetching profile from LeetCode…
          </ThemedText>
        </View>
      ) : null}

      {error ? (
        <View
          style={[
            styles.notice,
            {
              backgroundColor: withAlpha(theme.warning, 0.08),
              borderLeftColor: theme.warning,
            },
          ]}
          accessibilityRole="alert"
        >
          <ThemedText variant="small" themeColor="textSecondary">
            {error}
          </ThemedText>
        </View>
      ) : null}

      {hasSnapshotForAccount ? (
        <>
          <View style={styles.statsGrid}>
            <Metric
              label="Solved"
              value={String(snapshot.solved.total)}
              hint={`E ${snapshot.solved.easy} · M ${snapshot.solved.medium} · H ${snapshot.solved.hard}`}
            />
            <Metric
              label="Contest"
              value={snapshot.contest.rating !== null ? String(snapshot.contest.rating) : '—'}
              hint={
                snapshot.contest.globalRanking !== null
                  ? `#${snapshot.contest.globalRanking.toLocaleString()}`
                  : 'Unrated'
              }
            />
            <Metric
              label="Rank"
              value={
                snapshot.profileRanking !== null
                  ? `#${snapshot.profileRanking.toLocaleString()}`
                  : '—'
              }
              hint={
                snapshot.contest.attendedContestsCount !== null
                  ? `${snapshot.contest.attendedContestsCount} contests`
                  : 'Profile rank'
              }
            />
          </View>

          {!compact && snapshot.recentAccepted.length > 0 ? (
            <View style={[styles.recentSection, { borderTopColor: theme.border }]}>
              <ThemedText variant="label" themeColor="textMuted">
                Recent accepted
              </ThemedText>
              {snapshot.recentAccepted.slice(0, 5).map((sub) => (
                <View key={sub.id} style={styles.recentRow}>
                  <ThemedText variant="smallBold" numberOfLines={1} style={styles.flex1}>
                    {sub.title}
                  </ThemedText>
                  <ThemedText variant="code" themeColor="textMuted">
                    {formatSyncTime(sub.submittedAt)}
                  </ThemedText>
                </View>
              ))}
            </View>
          ) : null}

          <View style={[styles.footer, { borderTopColor: theme.border }]}>
            <ThemedText variant="small" themeColor="textMuted">
              Public GraphQL · Ownership unverified{fromCache ? ' · Cached' : ''}
            </ThemedText>
            <ThemedText variant="code" themeColor="textMuted">
              {formatSyncTime(snapshot.profileFetchedAt)}
            </ThemedText>
          </View>
        </>
      ) : status !== 'loading' && !error ? (
        <ThemedText variant="small" themeColor="textMuted">
          Tap Fetch to pull public solved counts and contest ranking.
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
  recentSection: {
    gap: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
  },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  flex1: {
    flex: 1,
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
