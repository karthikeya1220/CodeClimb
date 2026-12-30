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
 * Reusable live LeetCode card used on Home and Profile.
 *
 * Clearly distinguishes:
 * - Data source is LeetCode's undocumented public GraphQL endpoint (not an
 *   official versioned API),
 * - `Username found` (existence only) vs `Ownership unverified`,
 * - Unavailable fields rendered as `—` instead of fabricated values.
 */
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
            style={({ pressed }) => [styles.linkButton, pressed && styles.pressed]}
          >
            <ThemedText variant="smallBold" themeColor="accent">
              Link username
            </ThemedText>
          </Pressable>
        </View>
        <ThemedText variant="small" themeColor="textSecondary">
          Link your LeetCode username to fetch public solved counts, contest stats, and recent
          accepted submissions.
        </ThemedText>
      </View>
    );
  }

  const handleRefresh = () => {
    if (!authUser) {
      return;
    }
    void sync(db, authUser.id, lcAccount.username);
  };

  const hasSnapshotForAccount =
    snapshot !== null && snapshot.usernameKey === normalizeLeetCodeUsername(lcAccount.username);

  return (
    <View style={cardStyle}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <PlatformBadge platform="leetcode" size="sm" />
          <ThemedText variant="smallBold">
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
            Fetching public profile from LeetCode…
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
                Username found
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
              Fetched {formatSyncTime(snapshot.profileFetchedAt)}
            </ThemedText>
          </View>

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
            <View style={styles.recentSection}>
              <ThemedText variant="label" themeColor="textMuted">
                Recent accepted
              </ThemedText>
              {snapshot.recentAccepted.slice(0, 5).map((sub) => (
                <View key={sub.id} style={styles.recentRow}>
                  <ThemedText variant="smallBold" numberOfLines={1} style={styles.recentTitle}>
                    {sub.title}
                  </ThemedText>
                  <ThemedText variant="small" themeColor="textMuted">
                    {formatSyncTime(sub.submittedAt)}
                  </ThemedText>
                </View>
              ))}
            </View>
          ) : null}

          {!compact ? (
            <ThemedText variant="small" themeColor="textMuted">
              Source: LeetCode public GraphQL (unofficial endpoint; availability may vary).
            </ThemedText>
          ) : null}
        </>
      ) : status !== 'loading' ? (
        <ThemedText variant="small" themeColor="textSecondary">
          Tap Sync to fetch public stats for this username from LeetCode.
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
  recentSection: {
    gap: Spacing.one,
    paddingTop: Spacing.one,
  },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  recentTitle: {
    flex: 1,
  },
  pressed: {
    opacity: 0.7,
  },
});
