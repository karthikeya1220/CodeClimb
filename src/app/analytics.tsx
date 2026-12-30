import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { BarChart3, X } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { computeSkillAnalytics, type SkillEstimate } from '@/analytics/engine';
import { loadProgressSnapshots, type ProgressSnapshotRecord } from '@/analytics/snapshots';
import { PlatformBadge } from '@/components/platform-badge';
import { ProgressBar } from '@/components/progress-bar';
import { ScreenContainer } from '@/components/screen-container';
import { SectionHeader } from '@/components/section-header';
import { EmptyState } from '@/components/states';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, withAlpha } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuthStore } from '@/store/auth';
import { useCodeChefStore } from '@/store/codechef';
import { useCodeforcesStore } from '@/store/codeforces';
import { useLeetCodeStore } from '@/store/leetcode';

const ESTIMATE_META: Record<
  SkillEstimate,
  { label: string; tone: 'good' | 'accent' | 'warn' | 'bad' | 'muted' }
> = {
  consistent: { label: 'Consistent (est.)', tone: 'good' },
  improving: { label: 'Improving (est.)', tone: 'accent' },
  developing: { label: 'Developing (est.)', tone: 'warn' },
  needs_practice: { label: 'Needs practice (est.)', tone: 'bad' },
  insufficient_data: { label: 'Insufficient data', tone: 'muted' },
};

export default function AnalyticsScreen() {
  const db = useSQLiteContext();
  const theme = useTheme();
  const authUser = useAuthStore((state) => state.user);

  const cfSnapshot = useCodeforcesStore((state) => state.snapshot);
  const lcSnapshot = useLeetCodeStore((state) => state.snapshot);
  const ccSnapshot = useCodeChefStore((state) => state.snapshot);

  const [nowMs] = useState(() => Date.now());
  const [snapshots, setSnapshots] = useState<ProgressSnapshotRecord[]>([]);

  useEffect(() => {
    if (!authUser) {
      return;
    }
    let active = true;
    void loadProgressSnapshots(db, authUser.id).then((rows) => {
      if (active) setSnapshots(rows);
    });
    return () => {
      active = false;
    };
  }, [db, authUser, cfSnapshot?.lastSyncedAt, lcSnapshot?.lastSyncedAt, ccSnapshot?.lastUpdatedAt]);

  const visibleSnapshots = authUser ? snapshots : [];

  const analytics = useMemo(
    () =>
      computeSkillAnalytics({
        codeforces: cfSnapshot,
        leetcode: lcSnapshot,
        codechef: ccSnapshot,
        nowMs,
      }),
    [cfSnapshot, lcSnapshot, ccSnapshot, nowMs],
  );

  const hasAnyPlatformData = cfSnapshot !== null || lcSnapshot !== null || ccSnapshot !== null;
  const maxDaily = Math.max(
    1,
    ...analytics.activity.dailySeries.map((point) => point.uniqueSolved),
  );

  const card = { backgroundColor: theme.backgroundElement, borderColor: theme.border };

  const toneColor = (tone: 'good' | 'accent' | 'warn' | 'bad' | 'muted') => {
    if (tone === 'good') return theme.success;
    if (tone === 'accent') return theme.accent;
    if (tone === 'warn') return theme.warning;
    if (tone === 'bad') return theme.danger;
    return theme.textMuted;
  };

  return (
    <ScreenContainer
      title="Analytics"
      subtitle="Estimates from local cache"
      trailing={
        <Pressable
          onPress={() => router.back()}
          accessibilityLabel="Close analytics"
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.closeButton,
            { backgroundColor: theme.backgroundElement, borderColor: theme.border },
            pressed && styles.pressed,
          ]}
        >
          <X size={16} color={theme.textSecondary} strokeWidth={1.75} />
        </Pressable>
      }
    >
      {!hasAnyPlatformData ? (
        <EmptyState
          icon={BarChart3}
          title="No analytics yet"
          description="Sync Codeforces, sync LeetCode, or enter manual CodeChef stats from your Profile to unlock skill analytics."
          actionLabel="Go back"
          onAction={() => router.back()}
        />
      ) : (
        <>
          {/* Overview */}
          <View style={styles.section}>
            <SectionHeader
              title="Overview"
              subtitle="Platform ratings and solved counts stay separate"
            />
            <View style={[styles.card, card]}>
              <View style={styles.summaryRow}>
                <PlatformBadge platform="codeforces" size="sm" />
                <ThemedText variant="smallBold">
                  {cfSnapshot
                    ? `${cfSnapshot.stats.uniqueSolvedCount} solved · ${cfSnapshot.stats.currentRating ?? 'Unrated'}`
                    : 'Not synced'}
                </ThemedText>
              </View>
              <View style={[styles.summaryRow, styles.divider, { borderTopColor: theme.border }]}>
                <PlatformBadge platform="leetcode" size="sm" />
                <ThemedText variant="smallBold">
                  {lcSnapshot
                    ? `${lcSnapshot.solved.total} solved · ${lcSnapshot.contest.rating ?? 'Unrated'}`
                    : 'Not synced'}
                </ThemedText>
              </View>
              <View style={[styles.summaryRow, styles.divider, { borderTopColor: theme.border }]}>
                <PlatformBadge platform="codechef" size="sm" />
                <ThemedText variant="smallBold">
                  {ccSnapshot
                    ? `${ccSnapshot.totalSolved ?? '—'} solved · ${ccSnapshot.rating ?? '—'} (manual)`
                    : 'No manual stats'}
                </ThemedText>
              </View>
            </View>
          </View>

          {/* Activity */}
          <View style={styles.section}>
            <SectionHeader
              title="Activity (last 14 days)"
              subtitle={
                analytics.activity.hasSubmissionData
                  ? 'Unique accepted problems per local day'
                  : 'Sync Codeforces or LeetCode for activity history'
              }
            />
            {analytics.activity.hasSubmissionData ? (
              <View style={[styles.card, card]}>
                <View style={styles.metricsRow}>
                  <MiniMetric
                    label="7-day solved"
                    value={String(analytics.activity.weeklyUniqueSolved ?? 0)}
                  />
                  <MiniMetric
                    label="Active / 14d"
                    value={String(analytics.activity.activeDaysLast14 ?? 0)}
                  />
                  <MiniMetric
                    label="Streak"
                    value={`${analytics.activity.currentStreakDays ?? 0}d`}
                    hint={`Best ${analytics.activity.longestStreakDays ?? 0}d`}
                  />
                </View>

                <View style={styles.barChart}>
                  {analytics.activity.dailySeries.map((point) => {
                    const heightPct = Math.round((point.uniqueSolved / maxDaily) * 100);
                    return (
                      <View key={point.dateKey} style={styles.barCol}>
                        <View
                          style={[styles.barTrack, { backgroundColor: theme.backgroundSelected }]}
                        >
                          <View
                            style={[
                              styles.barFill,
                              {
                                height: `${point.uniqueSolved > 0 ? Math.max(12, heightPct) : 0}%`,
                                backgroundColor: theme.accent,
                              },
                            ]}
                          />
                        </View>
                        <ThemedText variant="small" themeColor="textMuted">
                          {point.label}
                        </ThemedText>
                      </View>
                    );
                  })}
                </View>
              </View>
            ) : (
              <View style={[styles.card, card]}>
                <ThemedText variant="small" themeColor="textSecondary">
                  No submission timestamps available yet.
                </ThemedText>
              </View>
            )}
          </View>

          {/* Topic performance (Codeforces tags only) */}
          <View style={styles.section}>
            <SectionHeader
              title="Topic performance (Codeforces)"
              subtitle="Estimates require ≥3 attempted problems per tag"
            />
            {analytics.topics.length === 0 ? (
              <View style={[styles.card, card]}>
                <ThemedText variant="small" themeColor="textSecondary">
                  No Codeforces topic tags available. LeetCode public GraphQL and manual CodeChef
                  stats do not expose topic tags.
                </ThemedText>
              </View>
            ) : (
              <View style={[styles.card, card]}>
                {analytics.topics.slice(0, 12).map((row, index) => {
                  const meta = ESTIMATE_META[row.classification];
                  const color = toneColor(meta.tone);
                  return (
                    <View
                      key={row.topic}
                      style={[
                        styles.topicRow,
                        index > 0 && [styles.divider, { borderTopColor: theme.border }],
                      ]}
                    >
                      <View style={styles.topicHeader}>
                        <ThemedText variant="smallBold">{row.topic}</ThemedText>
                        <View
                          style={[
                            styles.pill,
                            { backgroundColor: withAlpha(color, 0.14), borderColor: color },
                          ]}
                        >
                          <ThemedText variant="smallBold" style={{ color }}>
                            {meta.label}
                          </ThemedText>
                        </View>
                      </View>
                      <ThemedText variant="small" themeColor="textMuted">
                        {row.acceptedProblems} / {row.attemptedProblems} problems solved ·{' '}
                        {row.acceptanceRate !== null
                          ? `${Math.round(row.acceptanceRate * 100)}% submission AC`
                          : 'No decisive submissions'}
                      </ThemedText>
                    </View>
                  );
                })}
              </View>
            )}
          </View>

          {/* Difficulty progression */}
          <View style={styles.section}>
            <SectionHeader title="Difficulty progression" subtitle="Separate scales per platform" />
            {analytics.cfDifficultyBands.length > 0 ? (
              <View style={[styles.card, card]}>
                <PlatformBadge platform="codeforces" size="sm" />
                {analytics.cfDifficultyBands.map((band) => (
                  <ProgressBar
                    key={band.label}
                    value={band.acceptedProblems}
                    max={Math.max(band.attemptedProblems, 1)}
                    color={theme.codeforces}
                    height={6}
                    label={`${band.label}: ${band.acceptedProblems}/${band.attemptedProblems} solved`}
                  />
                ))}
              </View>
            ) : null}

            {analytics.lcDifficulty ? (
              <View style={[styles.card, card]}>
                <PlatformBadge platform="leetcode" size="sm" />
                <ProgressBar
                  value={analytics.lcDifficulty.easy}
                  max={Math.max(analytics.lcDifficulty.total, 1)}
                  color={theme.success}
                  height={6}
                  label={`Easy: ${analytics.lcDifficulty.easy}`}
                />
                <ProgressBar
                  value={analytics.lcDifficulty.medium}
                  max={Math.max(analytics.lcDifficulty.total, 1)}
                  color={theme.warning}
                  height={6}
                  label={`Medium: ${analytics.lcDifficulty.medium}`}
                />
                <ProgressBar
                  value={analytics.lcDifficulty.hard}
                  max={Math.max(analytics.lcDifficulty.total, 1)}
                  color={theme.danger}
                  height={6}
                  label={`Hard: ${analytics.lcDifficulty.hard}`}
                />
              </View>
            ) : null}
          </View>

          {/* Historical snapshots */}
          <View style={styles.section}>
            <SectionHeader
              title="Historical snapshots"
              subtitle="Recorded locally after successful syncs (1/day/platform)"
            />
            <View style={[styles.card, card]}>
              {visibleSnapshots.length <= 1 ? (
                <ThemedText variant="small" themeColor="textSecondary">
                  Historical trends begin from the date tracking started. Keep syncing daily to
                  build your local timeline ({visibleSnapshots.length} snapshot
                  {visibleSnapshots.length === 1 ? '' : 's'} recorded so far).
                </ThemedText>
              ) : (
                visibleSnapshots.slice(-6).map((snap, index) => (
                  <View
                    key={`${snap.platform}-${snap.snapshotDate}`}
                    style={[
                      styles.summaryRow,
                      index > 0 && [styles.divider, { borderTopColor: theme.border }],
                    ]}
                  >
                    <ThemedText variant="small" themeColor="textMuted">
                      {snap.snapshotDate} · {snap.platform}
                    </ThemedText>
                    <ThemedText variant="smallBold">
                      {snap.payload.totalSolved ?? '—'} solved · {snap.payload.rating ?? '—'}
                    </ThemedText>
                  </View>
                ))
              )}
            </View>
          </View>

          {/* Data limitations */}
          {analytics.limitations.length > 0 ? (
            <View style={[styles.card, card]}>
              <ThemedText variant="label" themeColor="textMuted">
                Data coverage notes
              </ThemedText>
              {analytics.limitations.map((note) => (
                <ThemedText key={note} variant="small" themeColor="textSecondary">
                  • {note}
                </ThemedText>
              ))}
            </View>
          ) : null}
        </>
      )}
    </ScreenContainer>
  );
}

function MiniMetric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <View style={styles.miniMetric}>
      <ThemedText variant="label" themeColor="textMuted">
        {label}
      </ThemedText>
      <ThemedText variant="subtitle">{value}</ThemedText>
      {hint ? (
        <ThemedText variant="small" themeColor="textSecondary">
          {hint}
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  closeButton: {
    width: 34,
    height: 34,
    borderRadius: Radius.xs,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  section: {
    gap: 10,
  },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.lg,
    padding: 14,
    gap: 10,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.two,
  },
  metricsRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  miniMetric: {
    flex: 1,
    gap: 2,
  },
  barChart: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 84,
    gap: 4,
    paddingTop: Spacing.two,
  },
  barCol: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
    height: '100%',
  },
  barTrack: {
    flex: 1,
    width: '100%',
    borderRadius: 4,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  barFill: {
    width: '100%',
    borderRadius: 4,
  },
  topicRow: {
    gap: 4,
  },
  topicHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  pill: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.pill,
    paddingVertical: 2,
    paddingHorizontal: Spacing.two,
  },
  pressed: {
    opacity: 0.7,
  },
});
