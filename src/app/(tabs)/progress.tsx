import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { BarChart3 } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { computeLeetCodeProgress } from '@/analytics/engine';
import { loadProgressSnapshots, type ProgressSnapshotRecord } from '@/analytics/snapshots';
import { ActivityHeatmap } from '@/components/activity-heatmap';
import { FocusDonut } from '@/components/focus-donut';
import { ListRow } from '@/components/list-row';
import { ScreenContainer } from '@/components/screen-container';
import { SectionHeader } from '@/components/section-header';
import { EmptyState } from '@/components/states';
import { Card } from '@/components/surface';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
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

  if (!lcSnapshot) {
    return (
      <ScreenContainer title="Progress" tabBarSpace>
        <EmptyState
          icon={BarChart3}
          title="No LeetCode data yet"
          description="Link and sync your LeetCode username to view your focus donut, activity heatmap, and daily snapshots."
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

  return (
    <ScreenContainer title="Progress" tabBarSpace>
      {/* ── 3 sculpted metric tiles (mirrors Profile reference) ───────── */}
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

      {/* ── Segmented Focus Donut card (mirrors Insights reference) ───── */}
      {donutSegments.length > 0 ? (
        <View style={styles.section}>
          <SectionHeader title="Difficulty split" />
          <Card>
            <FocusDonut segments={donutSegments} size={112} />
          </Card>
        </View>
      ) : null}

      {/* ── Activity heatmap card (mirrors GitHub commits card) ───────── */}
      <View style={styles.section}>
        <SectionHeader title="Activity" />
        <Card>
          <ActivityHeatmap
            series={activity.dailySeries}
            subtitle={`${activity.weeklyUniqueSolved ?? 0} this week`}
          />
          <View style={[styles.streakRow, { borderTopColor: theme.track }]}>
            <View style={styles.streakItem}>
              <ThemedText variant="subtitle">
                {activity.currentStreakDays !== null ? `${activity.currentStreakDays}d` : '—'}
              </ThemedText>
              <ThemedText variant="eyebrow" themeColor="muted">
                Current streak
              </ThemedText>
            </View>
            <View style={styles.streakItem}>
              <ThemedText variant="subtitle">
                {activity.longestStreakDays !== null ? `${activity.longestStreakDays}d` : '—'}
              </ThemedText>
              <ThemedText variant="eyebrow" themeColor="muted">
                Best streak
              </ThemedText>
            </View>
            <View style={styles.streakItem}>
              <ThemedText variant="subtitle">
                {activity.activeDaysLast14 !== null ? `${activity.activeDaysLast14}/14` : '—'}
              </ThemedText>
              <ThemedText variant="eyebrow" themeColor="muted">
                Active days
              </ThemedText>
            </View>
          </View>
        </Card>
      </View>

      {/* ── Breakdown / daily snapshots ───────────────────────────────── */}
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
              .map((snap, index) => (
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
                      <ThemedText variant="subtitle">{snap.payload.totalSolved ?? '—'}</ThemedText>
                      <ThemedText variant="eyebrow" themeColor="muted">
                        {snap.payload.rating !== null ? `★ ${snap.payload.rating}` : 'solved'}
                      </ThemedText>
                    </View>
                  }
                />
              ))}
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
  section: {
    gap: 10,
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
