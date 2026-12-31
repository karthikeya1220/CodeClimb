import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { BarChart3 } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { computeLeetCodeProgress } from '@/analytics/engine';
import { loadProgressSnapshots, type ProgressSnapshotRecord } from '@/analytics/snapshots';
import { ListRow } from '@/components/list-row';
import { Metric, MetricRow } from '@/components/metric';
import { ProgressBar } from '@/components/progress-bar';
import { ScreenContainer } from '@/components/screen-container';
import { SectionHeader } from '@/components/section-header';
import { EmptyState, Notice } from '@/components/states';
import { Card } from '@/components/surface';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuthStore } from '@/store/auth';
import { useLeetCodeStore } from '@/store/leetcode';

export default function ProgressScreen() {
  const db = useSQLiteContext();
  const theme = useTheme();
  const authUser = useAuthStore((state) => state.user);
  const lcSnapshot = useLeetCodeStore((state) => state.snapshot);

  const [nowMs] = useState(() => Date.now());
  const [snapshots, setSnapshots] = useState<ProgressSnapshotRecord[]>([]);

  useEffect(() => {
    if (!authUser) {
      return;
    }
    let cancelled = false;
    void loadProgressSnapshots(db, authUser.id, 'leetcode')
      .then((rows) => {
        if (!cancelled) setSnapshots(rows);
      })
      .catch(() => {
        if (!cancelled) setSnapshots([]);
      });
    return () => {
      cancelled = true;
    };
  }, [db, authUser, lcSnapshot]);

  const visibleSnapshots = authUser ? snapshots : [];

  const progress = useMemo(
    () => computeLeetCodeProgress({ leetcode: lcSnapshot, nowMs }),
    [lcSnapshot, nowMs],
  );

  const { difficulty, contest, profileRanking, activity, limitations } = progress;

  const maxDaily = useMemo(
    () => Math.max(1, ...activity.dailySeries.map((point) => point.uniqueSolved)),
    [activity.dailySeries],
  );

  if (!lcSnapshot) {
    return (
      <ScreenContainer
        title="Progress"
        subtitle="LeetCode difficulty, streaks & history"
        tabBarSpace
      >
        <EmptyState
          icon={BarChart3}
          title="No LeetCode data yet"
          description="Link and sync your LeetCode username to track solved counts, contest rating, 14-day activity, and daily snapshots."
          actionLabel="Link LeetCode"
          onAction={() => router.push('/accounts')}
        />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer title="Progress" subtitle="LeetCode difficulty, streaks & history" tabBarSpace>
      {/* ── Key metrics ──────────────────────────────────────────────── */}
      <Card elevation>
        <MetricRow>
          <Metric
            label="Solved"
            value={difficulty ? String(difficulty.total) : '—'}
            hint="All time"
          />
          <Metric
            label="Rating"
            value={
              contest?.rating !== null && contest?.rating !== undefined
                ? String(contest.rating)
                : '—'
            }
            hint={
              contest?.globalRanking !== null && contest?.globalRanking !== undefined
                ? `#${contest.globalRanking.toLocaleString()}`
                : 'Unrated'
            }
          />
          <Metric
            label="Profile"
            value={profileRanking !== null ? `#${profileRanking.toLocaleString()}` : '—'}
            hint={
              contest?.attendedContestsCount !== null &&
              contest?.attendedContestsCount !== undefined
                ? `${contest.attendedContestsCount} contests`
                : 'Ranking'
            }
          />
        </MetricRow>
      </Card>

      {/* ── Difficulty distribution ──────────────────────────────────── */}
      {difficulty ? (
        <View style={styles.section}>
          <SectionHeader title="Difficulty split" subtitle={`${difficulty.total} total solved`} />
          <Card>
            <View style={styles.barStack}>
              <ProgressBar
                value={difficulty.easy}
                max={Math.max(difficulty.total, 1)}
                color={theme.easy}
                label="Easy"
                trailingLabel={`${difficulty.easy}`}
              />
              <ProgressBar
                value={difficulty.medium}
                max={Math.max(difficulty.total, 1)}
                color={theme.medium}
                label="Medium"
                trailingLabel={`${difficulty.medium}`}
              />
              <ProgressBar
                value={difficulty.hard}
                max={Math.max(difficulty.total, 1)}
                color={theme.hard}
                label="Hard"
                trailingLabel={`${difficulty.hard}`}
              />
            </View>
          </Card>
        </View>
      ) : null}

      {/* ── 14-day activity ──────────────────────────────────────────── */}
      <View style={styles.section}>
        <SectionHeader title="Recent activity" subtitle="Last 14 local calendar days" />
        <Card style={styles.activityCard}>
          <MetricRow>
            <Metric
              label="This week"
              value={
                activity.weeklyUniqueSolved !== null ? String(activity.weeklyUniqueSolved) : '—'
              }
              hint="unique solved"
            />
            <Metric
              label="Streak"
              value={activity.currentStreakDays !== null ? `${activity.currentStreakDays}d` : '—'}
              hint={
                activity.longestStreakDays !== null
                  ? `Best ${activity.longestStreakDays}d`
                  : undefined
              }
            />
            <Metric
              label="Active days"
              value={activity.activeDaysLast14 !== null ? `${activity.activeDaysLast14}/14` : '—'}
              hint="last 2 weeks"
            />
          </MetricRow>

          <View style={styles.chart} accessibilityLabel="14-day activity bar chart">
            {activity.dailySeries.map((point) => {
              const heightPct =
                point.uniqueSolved > 0 ? Math.max(14, (point.uniqueSolved / maxDaily) * 100) : 6;
              return (
                <View key={point.dateKey} style={styles.barCol}>
                  <View style={styles.barTrack}>
                    <View
                      style={[
                        styles.barFill,
                        {
                          height: `${heightPct}%`,
                          backgroundColor:
                            point.uniqueSolved > 0 ? theme.accent : theme.backgroundSelected,
                        },
                      ]}
                    />
                  </View>
                  <ThemedText variant="small" themeColor="textMuted" style={styles.barLabel}>
                    {point.label}
                  </ThemedText>
                </View>
              );
            })}
          </View>
        </Card>
      </View>

      {/* ── Historical snapshots ─────────────────────────────────────── */}
      <View style={styles.section}>
        <SectionHeader title="History snapshots" subtitle="Recorded locally on each day you sync" />
        {visibleSnapshots.length === 0 ? (
          <Card>
            <ThemedText variant="small" themeColor="textSecondary">
              Historical trends begin on the first day you sync LeetCode. No past values are
              backfilled.
            </ThemedText>
          </Card>
        ) : (
          <Card padded={false}>
            {[...visibleSnapshots]
              .reverse()
              .slice(0, 14)
              .map((snap, index) => (
                <ListRow
                  key={`${snap.snapshotDate}-${snap.platform}`}
                  divider={index > 0}
                  title={<ThemedText variant="code">{snap.snapshotDate}</ThemedText>}
                  subtitle={
                    <ThemedText variant="small" themeColor="textSecondary">
                      {snap.payload.easy !== undefined && snap.payload.easy !== null
                        ? `E ${snap.payload.easy} · M ${snap.payload.medium ?? 0} · H ${snap.payload.hard ?? 0}`
                        : 'Daily snapshot'}
                    </ThemedText>
                  }
                  trailing={
                    <View style={styles.snapTrailing}>
                      <ThemedText variant="subtitle">{snap.payload.totalSolved ?? '—'}</ThemedText>
                      <ThemedText variant="small" themeColor="textMuted">
                        {snap.payload.rating !== null ? `★ ${snap.payload.rating}` : 'solved'}
                      </ThemedText>
                    </View>
                  }
                />
              ))}
          </Card>
        )}
      </View>

      {/* ── Honest data limitations ──────────────────────────────────── */}
      {limitations.length > 0 ? (
        <Notice tone="info">
          <View style={styles.limitations}>
            {limitations.map((line) => (
              <ThemedText key={line} variant="small" themeColor="textSecondary">
                {line}
              </ThemedText>
            ))}
          </View>
        </Notice>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: Spacing.stack,
  },
  barStack: {
    gap: Spacing.stack,
  },
  activityCard: {
    gap: Spacing.four,
  },
  chart: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 92,
    gap: 4,
    paddingTop: Spacing.two,
  },
  barCol: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
    height: '100%',
  },
  barTrack: {
    flex: 1,
    width: '100%',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  barFill: {
    width: '72%',
    maxWidth: 14,
    borderRadius: Radius.pill,
  },
  barLabel: {
    fontSize: 10,
    lineHeight: 12,
  },
  snapTrailing: {
    alignItems: 'flex-end',
    gap: 1,
  },
  limitations: {
    gap: 4,
  },
});
