import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { BarChart3, X } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { computeSkillAnalytics, type SkillEstimate } from '@/analytics/engine';
import { loadProgressSnapshots, type ProgressSnapshotRecord } from '@/analytics/snapshots';
import { ListRow } from '@/components/list-row';
import { Metric, MetricRow } from '@/components/metric';
import { PlatformBadge } from '@/components/platform-badge';
import { ProgressBar } from '@/components/progress-bar';
import { ScreenContainer } from '@/components/screen-container';
import { SectionHeader } from '@/components/section-header';
import { Card } from '@/components/surface';
import { EmptyState, LoadingState, Notice } from '@/components/states';
import { ThemedText } from '@/components/themed-text';
import { Hairline, Radius, Spacing, withAlpha } from '@/constants/theme';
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
  // `null` until the first local read resolves — drives the loading state.
  const [snapshots, setSnapshots] = useState<ProgressSnapshotRecord[] | null>(null);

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

  const snapshotsLoading = authUser !== null && snapshots === null;
  const visibleSnapshots = authUser ? (snapshots ?? []) : [];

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

  const activity = analytics.activity;
  const hasAnyPlatformData = cfSnapshot !== null || lcSnapshot !== null || ccSnapshot !== null;
  const maxDaily = Math.max(1, ...activity.dailySeries.map((point) => point.uniqueSolved));
  const peakSolved = Math.max(0, ...activity.dailySeries.map((point) => point.uniqueSolved));

  const toneColor = (tone: 'good' | 'accent' | 'warn' | 'bad' | 'muted') => {
    if (tone === 'good') return theme.success;
    if (tone === 'accent') return theme.accent;
    if (tone === 'warn') return theme.warning;
    if (tone === 'bad') return theme.danger;
    return theme.textMuted;
  };

  const overviewRows = [
    {
      platform: 'codeforces',
      value: cfSnapshot ? `${cfSnapshot.stats.uniqueSolvedCount} solved` : '—',
      caption: cfSnapshot ? `Rating ${cfSnapshot.stats.currentRating ?? 'Unrated'}` : 'Not synced',
    },
    {
      platform: 'leetcode',
      value: lcSnapshot ? `${lcSnapshot.solved.total} solved` : '—',
      caption: lcSnapshot ? `Rating ${lcSnapshot.contest.rating ?? 'Unrated'}` : 'Not synced',
    },
    {
      platform: 'codechef',
      value: ccSnapshot ? `${ccSnapshot.totalSolved ?? '—'} solved` : '—',
      caption: ccSnapshot ? `${ccSnapshot.rating ?? '—'} (manual)` : 'No manual stats',
    },
  ] as const;

  return (
    <ScreenContainer
      eyebrow="Insights"
      title="Analytics"
      subtitle="Estimates computed from your local cache"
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
            <Card padded={false}>
              {overviewRows.map((row, index) => (
                <ListRow
                  key={row.platform}
                  divider={index > 0}
                  leading={<PlatformBadge platform={row.platform} size="sm" />}
                  title={
                    <ThemedText variant="subtitle" numberOfLines={1}>
                      {row.value}
                    </ThemedText>
                  }
                  subtitle={
                    <ThemedText variant="small" themeColor="textMuted" numberOfLines={1}>
                      {row.caption}
                    </ThemedText>
                  }
                />
              ))}
            </Card>

            <Card>
              <MetricRow>
                <Metric
                  label="7-day solved"
                  value={
                    activity.hasSubmissionData ? String(activity.weeklyUniqueSolved ?? 0) : '—'
                  }
                  hint={activity.hasSubmissionData ? 'unique solved' : 'No feed yet'}
                />
                <Metric
                  label="Active / 14d"
                  value={activity.hasSubmissionData ? String(activity.activeDaysLast14 ?? 0) : '—'}
                  hint={activity.hasSubmissionData ? 'days with a solve' : 'Sync to track'}
                />
                <Metric
                  label="Streak"
                  value={activity.hasSubmissionData ? `${activity.currentStreakDays ?? 0}d` : '—'}
                  hint={
                    activity.hasSubmissionData
                      ? `Best ${activity.longestStreakDays ?? 0}d`
                      : 'Sync to track'
                  }
                />
              </MetricRow>
            </Card>
          </View>

          {/* Activity */}
          <View style={styles.section}>
            <SectionHeader
              title="Activity (last 14 days)"
              subtitle={
                activity.hasSubmissionData
                  ? 'Unique accepted problems per local day'
                  : 'Sync Codeforces or LeetCode for activity history'
              }
            />
            {activity.hasSubmissionData ? (
              <Card>
                <View style={styles.chart}>
                  <View style={styles.barRow}>
                    {activity.dailySeries.map((point) => {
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
                                  height:
                                    point.uniqueSolved > 0 ? `${Math.max(12, heightPct)}%` : 0,
                                  backgroundColor: theme.accent,
                                },
                              ]}
                            />
                          </View>
                        </View>
                      );
                    })}
                  </View>

                  <View style={[styles.baseline, { backgroundColor: theme.border }]} />

                  <View style={styles.labelRow}>
                    {activity.dailySeries.map((point) => (
                      <ThemedText
                        key={point.dateKey}
                        variant="label"
                        themeColor="textMuted"
                        style={styles.barLabel}
                      >
                        {point.label}
                      </ThemedText>
                    ))}
                  </View>

                  <View style={styles.chartLegend}>
                    <View style={styles.rowTitle}>
                      <View style={[styles.legendSwatch, { backgroundColor: theme.accent }]} />
                      <ThemedText variant="small" themeColor="textMuted">
                        Unique solved per local day
                      </ThemedText>
                    </View>
                    <ThemedText variant="small" themeColor="textMuted">
                      {peakSolved > 0 ? `Peak ${peakSolved}` : 'No solves yet'}
                    </ThemedText>
                  </View>
                </View>
              </Card>
            ) : (
              <Card>
                <ThemedText variant="small" themeColor="textSecondary">
                  No submission timestamps available yet, so no activity history can be shown.
                  Syncing Codeforces or LeetCode unlocks this chart.
                </ThemedText>
              </Card>
            )}
          </View>

          {/* Topic performance (Codeforces tags only) */}
          <View style={styles.section}>
            <SectionHeader
              title="Topic performance (Codeforces)"
              subtitle="Estimates require ≥3 attempted problems per tag"
            />
            {analytics.topics.length === 0 ? (
              <Card>
                <ThemedText variant="small" themeColor="textSecondary">
                  No Codeforces topic tags available. LeetCode public GraphQL and manual CodeChef
                  stats do not expose topic tags.
                </ThemedText>
              </Card>
            ) : (
              <Card padded={false}>
                {analytics.topics.slice(0, 12).map((row, index) => {
                  const meta = ESTIMATE_META[row.classification];
                  const color = toneColor(meta.tone);
                  return (
                    <ListRow
                      key={row.topic}
                      divider={index > 0}
                      title={
                        <View style={styles.rowTitle}>
                          <ThemedText variant="heading" numberOfLines={1}>
                            {row.topic}
                          </ThemedText>
                          <View style={[styles.pill, { backgroundColor: withAlpha(color, 0.12) }]}>
                            <ThemedText variant="label" style={{ color }} numberOfLines={1}>
                              {meta.label}
                            </ThemedText>
                          </View>
                        </View>
                      }
                      subtitle={
                        <ThemedText variant="small" themeColor="textSecondary">
                          {row.acceptanceRate !== null
                            ? `${Math.round(row.acceptanceRate * 100)}% submission AC`
                            : 'No decisive submissions'}
                        </ThemedText>
                      }
                      trailing={
                        <View style={styles.rowTrailing}>
                          <ThemedText variant="smallBold" numberOfLines={1}>
                            {row.acceptedProblems}/{row.attemptedProblems}
                          </ThemedText>
                          <ThemedText variant="small" themeColor="textMuted" numberOfLines={1}>
                            solved
                          </ThemedText>
                        </View>
                      }
                    />
                  );
                })}
              </Card>
            )}
          </View>

          {/* Difficulty progression */}
          <View style={styles.section}>
            <SectionHeader title="Difficulty progression" subtitle="Separate scales per platform" />
            {analytics.cfDifficultyBands.length > 0 ? (
              <Card style={styles.cardStack}>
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
              </Card>
            ) : null}

            {analytics.lcDifficulty ? (
              <Card style={styles.cardStack}>
                <PlatformBadge platform="leetcode" size="sm" />
                <ProgressBar
                  value={analytics.lcDifficulty.easy}
                  max={Math.max(analytics.lcDifficulty.total, 1)}
                  color={theme.easy}
                  height={6}
                  label="Easy"
                  trailingLabel={String(analytics.lcDifficulty.easy)}
                />
                <ProgressBar
                  value={analytics.lcDifficulty.medium}
                  max={Math.max(analytics.lcDifficulty.total, 1)}
                  color={theme.medium}
                  height={6}
                  label="Medium"
                  trailingLabel={String(analytics.lcDifficulty.medium)}
                />
                <ProgressBar
                  value={analytics.lcDifficulty.hard}
                  max={Math.max(analytics.lcDifficulty.total, 1)}
                  color={theme.hard}
                  height={6}
                  label="Hard"
                  trailingLabel={String(analytics.lcDifficulty.hard)}
                />
              </Card>
            ) : null}
          </View>

          {/* Historical snapshots */}
          <View style={styles.section}>
            <SectionHeader
              title="Historical snapshots"
              subtitle="Recorded locally after successful syncs (1/day/platform)"
              trailing={
                snapshotsLoading ? undefined : (
                  <ThemedText variant="smallBold" themeColor="textMuted">
                    {visibleSnapshots.length}
                  </ThemedText>
                )
              }
            />
            {snapshotsLoading ? (
              <LoadingState label="Loading snapshots…" />
            ) : visibleSnapshots.length <= 1 ? (
              <Card>
                <ThemedText variant="small" themeColor="textSecondary">
                  Historical trends begin from the date tracking started. Keep syncing daily to
                  build your local timeline ({visibleSnapshots.length} snapshot
                  {visibleSnapshots.length === 1 ? '' : 's'} recorded so far).
                </ThemedText>
              </Card>
            ) : (
              <Card padded={false}>
                {visibleSnapshots.slice(-6).map((snap, index) => (
                  <ListRow
                    key={`${snap.platform}-${snap.snapshotDate}`}
                    divider={index > 0}
                    title={
                      <ThemedText variant="smallBold" numberOfLines={1}>
                        {snap.snapshotDate}
                      </ThemedText>
                    }
                    subtitle={<PlatformBadge platform={snap.platform} size="sm" />}
                    trailing={
                      <View style={styles.rowTrailing}>
                        <ThemedText variant="smallBold" numberOfLines={1}>
                          {snap.payload.totalSolved ?? '—'} solved
                        </ThemedText>
                        <ThemedText variant="small" themeColor="textMuted" numberOfLines={1}>
                          Rating {snap.payload.rating ?? '—'}
                        </ThemedText>
                      </View>
                    }
                  />
                ))}
              </Card>
            )}
          </View>

          {/* Data limitations */}
          {analytics.limitations.length > 0 ? (
            <Notice tone="info">
              <ThemedText variant="label" themeColor="textSecondary">
                Data coverage notes
              </ThemedText>
              {analytics.limitations.map((note) => (
                <ThemedText key={note} variant="small" themeColor="textSecondary">
                  • {note}
                </ThemedText>
              ))}
            </Notice>
          ) : null}
        </>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  closeButton: {
    width: 34,
    height: 34,
    borderRadius: Radius.xs,
    borderWidth: Hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  section: {
    gap: Spacing.stack,
  },
  cardStack: {
    gap: Spacing.stack,
  },
  rowTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    flexShrink: 1,
  },
  rowTrailing: {
    alignItems: 'flex-end',
    gap: 1,
  },
  chart: {
    gap: Spacing.two,
  },
  barRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 4,
    height: 88,
  },
  barCol: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  barTrack: {
    width: '100%',
    flex: 1,
    borderRadius: Radius.xs,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  barFill: {
    width: '100%',
    borderRadius: Radius.xs,
  },
  baseline: {
    height: Hairline,
    width: '100%',
  },
  labelRow: {
    flexDirection: 'row',
    gap: 4,
  },
  barLabel: {
    flex: 1,
    textAlign: 'center',
  },
  chartLegend: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    marginTop: Spacing.half,
  },
  legendSwatch: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  pill: {
    borderRadius: Radius.pill,
    paddingVertical: 2,
    paddingHorizontal: Spacing.two,
    flexShrink: 0,
  },
  pressed: {
    opacity: 0.7,
  },
});
