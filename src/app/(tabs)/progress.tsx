import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { BarChart3, Download, Pencil } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, Share, StyleSheet, View } from 'react-native';
import Svg, { Circle, Polyline } from 'react-native-svg';

import { computeLeetCodeProgress } from '@/analytics/engine';
import { loadProgressSnapshots, type ProgressSnapshotRecord } from '@/analytics/snapshots';
import { ActivityHeatmap } from '@/components/activity-heatmap';
import { CircleButton } from '@/components/circle-button';
import { FocusDonut } from '@/components/focus-donut';
import { ListRow } from '@/components/list-row';
import { ProgressBar } from '@/components/progress-bar';
import { ScreenContainer } from '@/components/screen-container';
import { SectionHeader } from '@/components/section-header';
import { SegmentedControl, type SegmentedOption } from '@/components/segmented-control';
import { EmptyState } from '@/components/states';
import { Card } from '@/components/surface';
import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';
import { useAuthStore } from '@/store/auth';
import { useDataStore } from '@/store/data';
import { useLeetCodeStore } from '@/store/leetcode';

type RangeKey = '7d' | '14d' | 'all';

const RANGE_OPTIONS: readonly SegmentedOption<RangeKey>[] = [
  { value: '7d', label: '7D' },
  { value: '14d', label: '14D' },
  { value: 'all', label: 'All' },
];

export default function ProgressScreen() {
  const db = useSQLiteContext();
  const theme = useTheme();
  const authUser = useAuthStore((state) => state.user);
  const lcSnapshot = useLeetCodeStore((state) => state.snapshot);
  const goals = useDataStore((state) => state.goals);
  const solvedGoal =
    goals.find((g) => g.platform === 'leetcode' && g.goalType === 'solved_count')?.targetValue ??
    500;

  const [nowMs] = useState(() => Date.now());
  const [range, setRange] = useState<RangeKey>('14d');
  const [snapshots, setSnapshots] = useState<ProgressSnapshotRecord[]>([]);

  useEffect(() => {
    if (!authUser) return;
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

  const visibleSnapshots = useMemo(() => {
    if (!authUser) return [];
    if (range === '7d') return snapshots.slice(-7);
    if (range === '14d') return snapshots.slice(-14);
    return snapshots;
  }, [authUser, snapshots, range]);

  const progress = useMemo(
    () => computeLeetCodeProgress({ leetcode: lcSnapshot, nowMs }),
    [lcSnapshot, nowMs],
  );

  const { difficulty, contest, profileRanking, activity, limitations } = progress;

  const displayedSeries = useMemo(
    () => (range === '7d' ? activity.dailySeries.slice(-7) : activity.dailySeries),
    [activity.dailySeries, range],
  );

  const ratingPoints = useMemo(
    () =>
      visibleSnapshots
        .filter((s) => typeof s.payload.rating === 'number' && Number.isFinite(s.payload.rating))
        .map((s) => ({ date: s.snapshotDate, rating: s.payload.rating as number })),
    [visibleSnapshots],
  );

  const mostActiveWeekday = useMemo(() => {
    if (!activity.hasSubmissionData) return null;
    const counts = new Map<string, number>();
    for (const point of activity.dailySeries) {
      if (point.uniqueSolved <= 0) continue;
      const dayName = new Date(`${point.dateKey}T12:00:00`).toLocaleDateString(undefined, {
        weekday: 'short',
      });
      counts.set(dayName, (counts.get(dayName) ?? 0) + point.uniqueSolved);
    }
    let best: string | null = null;
    let max = 0;
    for (const [name, total] of counts) {
      if (total > max) {
        max = total;
        best = name;
      }
    }
    return best;
  }, [activity]);

  const handleExport = async () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      platform: 'leetcode',
      current: lcSnapshot
        ? {
            username: lcSnapshot.username,
            solved: lcSnapshot.solved,
            contest: lcSnapshot.contest,
            profileRanking: lcSnapshot.profileRanking,
          }
        : null,
      snapshots: authUser ? snapshots : [],
    };
    try {
      await Share.share({
        title: 'CodeClimb Progress Backup',
        message: JSON.stringify(payload, null, 2),
      });
    } catch {
      // User dismissed share sheet.
    }
  };

  if (!lcSnapshot) {
    return (
      <ScreenContainer title="Progress" tabBarSpace>
        <EmptyState
          icon={BarChart3}
          title="No LeetCode data yet"
          description="Link and sync your LeetCode username to view your focus donut, activity heatmap, rating trend, and daily snapshots."
          actionLabel="Link LeetCode"
          onAction={() => router.push('/accounts')}
        />
      </ScreenContainer>
    );
  }

  const donutSegments = difficulty
    ? [
        { label: 'Easy', value: difficulty.easy, color: theme.easy },
        { label: 'Medium', value: difficulty.medium, color: theme.medium },
        { label: 'Hard', value: difficulty.hard, color: theme.hard },
      ]
    : [];

  const milestonePct = difficulty
    ? Math.min(100, Math.round((difficulty.total / Math.max(1, solvedGoal)) * 1000) / 10)
    : 0;

  return (
    <ScreenContainer
      title="Progress"
      tabBarSpace
      trailing={
        <CircleButton
          size={40}
          onPress={() => void handleExport()}
          accessibilityLabel="Export progress backup JSON"
        >
          <Download size={17} color={theme.strong} strokeWidth={1.75} />
        </CircleButton>
      }
    >
      {/* 3 sculpted metric tiles */}
      <View style={styles.tileGrid}>
        <Card style={styles.tile}>
          <ThemedText variant="display">{difficulty ? difficulty.total : '—'}</ThemedText>
          <ThemedText variant="eyebrow" themeColor="muted">
            Solved
          </ThemedText>
        </Card>
        <Card style={styles.tile}>
          <ThemedText variant="display">
            {contest?.rating !== null && contest?.rating !== undefined ? contest.rating : '—'}
          </ThemedText>
          <ThemedText variant="eyebrow" themeColor="muted">
            Rating
          </ThemedText>
        </Card>
        <Card style={styles.tile}>
          <ThemedText variant="display">
            {profileRanking !== null
              ? profileRanking >= 1000
                ? `${Math.round(profileRanking / 1000)}k`
                : profileRanking
              : '—'}
          </ThemedText>
          <ThemedText variant="eyebrow" themeColor="muted">
            Rank
          </ThemedText>
        </Card>
      </View>

      {/* Long-term milestone card */}
      {difficulty ? (
        <Card style={styles.milestoneCard}>
          <View style={styles.milestoneHeader}>
            <View style={styles.milestoneTitle}>
              <ThemedText variant="heading">Milestone · {solvedGoal} solved</ThemedText>
              <ThemedText variant="small" themeColor="muted">
                {difficulty.total} / {solvedGoal} · {milestonePct}%
              </ThemedText>
            </View>
            <Pressable
              onPress={() => router.push('/profile')}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Edit milestone in Profile"
              style={({ pressed }) => [styles.editLink, pressed && { opacity: 0.65 }]}
            >
              <Pencil size={13} color={theme.muted} strokeWidth={1.75} />
              <ThemedText variant="label" themeColor="muted">
                Edit
              </ThemedText>
            </Pressable>
          </View>
          <ProgressBar
            value={difficulty.total}
            max={Math.max(1, solvedGoal)}
            height={5}
            color={difficulty.total >= solvedGoal ? theme.success : theme.accentBlue}
          />
        </Card>
      ) : null}

      {/* Time-range selector */}
      <SegmentedControl
        options={RANGE_OPTIONS}
        value={range}
        onChange={setRange}
        accessibilityLabel="Select progress time range"
      />

      {/* Rating trend line chart (pure SVG, shown when 2+ rated snapshots exist) */}
      {ratingPoints.length >= 2 ? (
        <View style={styles.section}>
          <SectionHeader
            title="Rating trend"
            trailing={
              <ThemedText variant="code" themeColor="muted">
                {ratingPoints.length} pts
              </ThemedText>
            }
          />
          <Card>
            <RatingTrendChart points={ratingPoints} />
          </Card>
        </View>
      ) : null}

      {/* Segmented Focus Donut card */}
      {donutSegments.length > 0 ? (
        <View style={styles.section}>
          <SectionHeader title="Difficulty split" />
          <Card>
            <FocusDonut segments={donutSegments} size={112} />
          </Card>
        </View>
      ) : null}

      {/* Activity heatmap card + consistency insights */}
      <View style={styles.section}>
        <SectionHeader title="Activity" />
        <Card>
          <ActivityHeatmap
            series={displayedSeries}
            subtitle={`${activity.weeklyUniqueSolved ?? 0} this week`}
          />
          <View style={[styles.streakRow, { borderTopColor: theme.track }]}>
            <View style={styles.streakItem}>
              <ThemedText variant="subtitle">
                {activity.currentStreakDays !== null ? `${activity.currentStreakDays}d` : '—'}
              </ThemedText>
              <ThemedText variant="eyebrow" themeColor="muted">
                Streak
              </ThemedText>
            </View>
            <View style={styles.streakItem}>
              <ThemedText variant="subtitle">
                {activity.longestStreakDays !== null ? `${activity.longestStreakDays}d` : '—'}
              </ThemedText>
              <ThemedText variant="eyebrow" themeColor="muted">
                Best
              </ThemedText>
            </View>
            <View style={styles.streakItem}>
              <ThemedText variant="subtitle">{mostActiveWeekday ?? '—'}</ThemedText>
              <ThemedText variant="eyebrow" themeColor="muted">
                Top day
              </ThemedText>
            </View>
          </View>
        </Card>
      </View>

      {/* Breakdown / daily snapshots with real delta indicators */}
      <View style={styles.section}>
        <SectionHeader title="Breakdown" />
        {visibleSnapshots.length === 0 ? (
          <Card>
            <ThemedText variant="small" themeColor="muted">
              Historical trends begin on the first day you sync LeetCode. Past values are never
              backfilled.
            </ThemedText>
          </Card>
        ) : (
          <Card padded={false}>
            {[...visibleSnapshots]
              .reverse()
              .slice(0, 14)
              .map((snap, index, arr) => {
                const prev = arr[index + 1];
                const solvedDelta =
                  prev && snap.payload.totalSolved !== null && prev.payload.totalSolved !== null
                    ? snap.payload.totalSolved - prev.payload.totalSolved
                    : null;
                return (
                  <ListRow
                    key={`${snap.snapshotDate}-${snap.platform}`}
                    divider={index > 0}
                    title={<ThemedText variant="heading">{snap.snapshotDate}</ThemedText>}
                    subtitle={
                      <ThemedText variant="small" themeColor="muted">
                        {snap.payload.easy !== undefined && snap.payload.easy !== null
                          ? `E ${snap.payload.easy} · M ${snap.payload.medium ?? 0} · H ${snap.payload.hard ?? 0}`
                          : 'Daily snapshot'}
                      </ThemedText>
                    }
                    trailing={
                      <View style={styles.snapTrailing}>
                        <ThemedText variant="subtitle">
                          {snap.payload.totalSolved ?? '—'}
                        </ThemedText>
                        <ThemedText
                          variant="eyebrow"
                          style={{
                            color:
                              solvedDelta !== null && solvedDelta > 0 ? theme.success : theme.muted,
                          }}
                        >
                          {solvedDelta !== null
                            ? `${solvedDelta >= 0 ? '+' : ''}${solvedDelta} vs prev`
                            : snap.payload.rating !== null
                              ? `★ ${snap.payload.rating}`
                              : 'solved'}
                        </ThemedText>
                      </View>
                    }
                  />
                );
              })}
          </Card>
        )}
      </View>

      {limitations.length > 0 ? (
        <View style={styles.notes}>
          {limitations.map((line) => (
            <ThemedText key={line} variant="small" themeColor="muted">
              {line}
            </ThemedText>
          ))}
        </View>
      ) : null}
    </ScreenContainer>
  );
}

function RatingTrendChart({ points }: { points: { date: string; rating: number }[] }) {
  const theme = useTheme();
  const width = 280;
  const height = 90;
  const pad = 10;

  const minR = Math.min(...points.map((p) => p.rating));
  const maxR = Math.max(...points.map((p) => p.rating));
  const span = Math.max(1, maxR - minR);

  const coords = points.map((p, idx) => {
    const x = pad + (idx / Math.max(1, points.length - 1)) * (width - pad * 2);
    const y = height - pad - ((p.rating - minR) / span) * (height - pad * 2);
    return { x, y, ...p };
  });

  const poly = coords.map((c) => `${c.x},${c.y}`).join(' ');
  const delta = points[points.length - 1].rating - points[0].rating;

  return (
    <View style={styles.trendWrap}>
      <View style={styles.trendHeader}>
        <ThemedText variant="small" themeColor="muted">
          {points[0].date} → {points[points.length - 1].date}
        </ThemedText>
        <ThemedText
          variant="smallBold"
          style={{ color: delta >= 0 ? theme.success : theme.danger }}
        >
          {delta >= 0 ? '+' : ''}
          {delta}
        </ThemedText>
      </View>
      <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
        <Polyline
          points={poly}
          fill="none"
          stroke={theme.accentBlue}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {coords.map((c) => (
          <Circle key={c.date} cx={c.x} cy={c.y} r={3.2} fill={theme.accentBlue} />
        ))}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  tileGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  tile: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingVertical: 16,
    paddingHorizontal: 8,
  },
  milestoneCard: {
    gap: 10,
  },
  milestoneHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  milestoneTitle: {
    gap: 2,
  },
  editLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    padding: 4,
  },
  section: {
    gap: 10,
  },
  trendWrap: {
    gap: 6,
  },
  trendHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  streakRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    marginTop: 14,
    paddingTop: 12,
  },
  streakItem: {
    alignItems: 'center',
    gap: 2,
    flex: 1,
  },
  snapTrailing: {
    alignItems: 'flex-end',
    gap: 1,
  },
  notes: {
    gap: 4,
    paddingHorizontal: 2,
  },
});
