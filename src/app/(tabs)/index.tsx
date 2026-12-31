import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import {
  ArrowRight,
  Check,
  ChevronRight,
  ExternalLink,
  RefreshCw,
  User,
} from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, View } from 'react-native';

import { computeLeetCodeProgress } from '@/analytics/engine';
import { ActivityHeatmap } from '@/components/activity-heatmap';
import { CircleButton } from '@/components/circle-button';
import { FocusDonut } from '@/components/focus-donut';
import { ListRow } from '@/components/list-row';
import { PlatformBadge } from '@/components/platform-badge';
import { ProgressBar } from '@/components/progress-bar';
import { ScreenContainer } from '@/components/screen-container';
import { SectionHeader } from '@/components/section-header';
import { Card, Divider } from '@/components/surface';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { HOME_SUMMARY_FIXTURE } from '@/fixtures/home';
import { useTheme } from '@/hooks/use-theme';
import { classifyContestPhase } from '@/platforms/contests/normalize';
import { buildLeetCodeHomeSummary } from '@/platforms/summary';
import { buildDailyRecommendations } from '@/recommendations/engine';
import { useAuthStore } from '@/store/auth';
import { useContestsStore } from '@/store/contests';
import { useDataStore } from '@/store/data';
import { useLeetCodeStore } from '@/store/leetcode';
import { useSettingsStore } from '@/store/settings';
import type { HomeSummary, MissionTask } from '@/types';

const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function formatMonthYear(date: Date): string {
  return date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

function formatShortTime(iso: string | null): string {
  if (!iso) return 'Never';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatLocalStartShort(utcIso: string): string {
  const date = new Date(utcIso);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';
  return date.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function HomeScreen() {
  const db = useSQLiteContext();
  const now = useMemo(() => new Date(), []);
  const nowMs = useMemo(() => now.getTime(), [now]);
  const theme = useTheme();

  const authUser = useAuthStore((state) => state.user);
  const accounts = useDataStore((state) => state.accounts);
  const dailyGoal = useSettingsStore((state) => state.settings.dailyGoal);

  const lcSnapshot = useLeetCodeStore((state) => state.snapshot);
  const lcFromCache = useLeetCodeStore((state) => state.fromCache);
  const lcSyncing = useLeetCodeStore((state) => state.syncing);
  const lcError = useLeetCodeStore((state) => state.error);
  const syncLeetCode = useLeetCodeStore((state) => state.sync);

  const lcContestSlice = useContestsStore((state) => state.platforms.leetcode);

  const summary = useMemo(
    () =>
      buildLeetCodeHomeSummary({
        accounts,
        leetcode: { snapshot: lcSnapshot, fromCache: lcFromCache, error: lcError },
      }),
    [accounts, lcSnapshot, lcFromCache, lcError],
  );

  const upcomingContests = useMemo(() => {
    const snap = lcContestSlice.snapshot;
    if (!snap) return [];
    return snap.contests.filter(
      (item) => classifyContestPhase(item.startAtUtc, item.endAtUtc, nowMs) === 'upcoming',
    );
  }, [lcContestSlice.snapshot, nowMs]);

  const nextContest = useMemo(
    () =>
      [...upcomingContests].sort(
        (a, b) => Date.parse(a.startAtUtc) - Date.parse(b.startAtUtc),
      )[0] ?? null,
    [upcomingContests],
  );

  const daily = useMemo(
    () =>
      buildDailyRecommendations({
        leetcode: lcSnapshot,
        upcomingContests,
        dailyGoal,
        dismissedIds: [],
        nowMs,
      }),
    [lcSnapshot, upcomingContests, dailyGoal, nowMs],
  );

  const progress = useMemo(
    () => computeLeetCodeProgress({ leetcode: lcSnapshot, nowMs }),
    [lcSnapshot, nowMs],
  );

  const missionQuery = useQuery({
    queryKey: ['home-summary'],
    queryFn: async (): Promise<HomeSummary> => HOME_SUMMARY_FIXTURE,
  });

  // 7-day Monday-start calendar week strip (matching Schedule reference screen).
  const weekDays = useMemo(() => {
    const dayOfWeek = (now.getDay() + 6) % 7; // Mon=0..Sun=6
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayOfWeek);
    return DAY_LABELS.map((label, i) => {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      return { label, day: d.getDate(), isToday: i === dayOfWeek };
    });
  }, [now]);

  const solvedToday = daily.solvedTodayCount;
  const activity = progress.activity;
  const nextRecommendation = daily.recommendations[0] ?? null;

  const handleSync = () => {
    if (!authUser || !summary.username) return;
    void syncLeetCode(db, authUser.id, summary.username);
  };

  const donutSegments =
    summary.linked && summary.solvedTotal !== null && summary.solvedTotal > 0
      ? [
          { label: 'Easy', value: summary.solvedEasy ?? 0, color: theme.easy },
          { label: 'Medium', value: summary.solvedMedium ?? 0, color: theme.medium },
          { label: 'Hard', value: summary.solvedHard ?? 0, color: theme.hard },
        ]
      : null;

  return (
    <ScreenContainer
      tabBarSpace
      header={
        <View style={styles.header}>
          <ThemedText variant="hero">Today</ThemedText>
          <View style={styles.headerActions}>
            {summary.linked ? (
              <CircleButton
                size={40}
                onPress={handleSync}
                disabled={lcSyncing}
                accessibilityLabel="Sync LeetCode data"
              >
                {lcSyncing ? (
                  <ActivityIndicator size="small" color={theme.strong} />
                ) : (
                  <RefreshCw size={17} color={theme.strong} strokeWidth={1.75} />
                )}
              </CircleButton>
            ) : null}
            <CircleButton
              size={40}
              onPress={() => router.push('/accounts')}
              accessibilityLabel={summary.linked ? 'Manage LeetCode account' : 'Link LeetCode'}
            >
              <User size={17} color={theme.strong} strokeWidth={1.75} />
            </CircleButton>
          </View>
        </View>
      }
    >
      {/* ── Week calendar strip (mirrors Schedule reference) ─────────── */}
      <View style={styles.weekBlock}>
        <ThemedText variant="heading">{formatMonthYear(now)}</ThemedText>
        <View style={styles.weekStrip}>
          {weekDays.map((item) => (
            <View
              key={item.label}
              style={[
                styles.dayCol,
                item.isToday && {
                  backgroundColor: theme.backgroundElement,
                  borderRadius: Radius.md,
                },
              ]}
            >
              <ThemedText
                variant="eyebrow"
                style={{ color: item.isToday ? theme.accentBlue : theme.muted }}
              >
                {item.label}
              </ThemedText>
              <ThemedText
                variant="smallBold"
                style={{ color: item.isToday ? theme.accentBlue : theme.text }}
              >
                {item.day}
              </ThemedText>
            </View>
          ))}
        </View>
      </View>

      {/* ── Daily goal + Streak / Rating compact tile card ────────────── */}
      <Card>
        <View style={styles.goalHeader}>
          <ThemedText variant="subtitle">
            {solvedToday !== null
              ? `${solvedToday} / ${dailyGoal} solved today`
              : `Goal · ${dailyGoal}/day`}
          </ThemedText>
          <ThemedText variant="small" themeColor="muted">
            {summary.linked ? `@${summary.username}` : 'Not linked'}
          </ThemedText>
        </View>
        <View style={styles.goalBar}>
          <ProgressBar value={solvedToday ?? 0} max={Math.max(dailyGoal, 1)} height={5} />
        </View>
        <View style={[styles.tileRow, { borderTopColor: theme.track }]}>
          <View style={styles.statTile}>
            <ThemedText variant="metric">
              {activity.hasSubmissionData ? `${activity.currentStreakDays ?? 0}d` : '—'}
            </ThemedText>
            <ThemedText variant="eyebrow" themeColor="muted">
              Streak
            </ThemedText>
          </View>
          <View style={[styles.statDivider, { backgroundColor: theme.track }]} />
          <View style={styles.statTile}>
            <ThemedText variant="metric">
              {activity.hasSubmissionData ? `${activity.weeklyUniqueSolved ?? 0}` : '—'}
            </ThemedText>
            <ThemedText variant="eyebrow" themeColor="muted">
              This week
            </ThemedText>
          </View>
          <View style={[styles.statDivider, { backgroundColor: theme.track }]} />
          <View style={styles.statTile}>
            <ThemedText variant="metric">
              {summary.contestRating !== null ? String(summary.contestRating) : '—'}
            </ThemedText>
            <ThemedText variant="eyebrow" themeColor="muted">
              Rating
            </ThemedText>
          </View>
        </View>
      </Card>

      {/* ── Focus distribution donut (mirrors reference Library/Insights card) ── */}
      {donutSegments ? (
        <View style={styles.section}>
          <SectionHeader
            title="Focus distribution"
            trailing={
              <Pressable onPress={() => router.push('/progress')} accessibilityRole="link">
                <ThemedText variant="smallBold" themeColor="muted">
                  See all
                </ThemedText>
              </Pressable>
            }
          />
          <Card>
            <FocusDonut segments={donutSegments} />
          </Card>
        </View>
      ) : null}

      {/* ── Activity heatmap (mirrors reference GitHub commits card) ─── */}
      {activity.hasSubmissionData ? (
        <View style={styles.section}>
          <SectionHeader title="Activity" />
          <Card>
            <ActivityHeatmap
              series={activity.dailySeries}
              subtitle={`${activity.weeklyUniqueSolved ?? 0} this week`}
            />
          </Card>
        </View>
      ) : null}

      {/* ── Suggested next card ──────────────────────────────────────── */}
      <View style={styles.section}>
        <SectionHeader title="Suggested next" />
        <Pressable
          onPress={() => {
            if (nextRecommendation?.problemUrl) {
              void Linking.openURL(nextRecommendation.problemUrl);
            } else {
              router.push('/practice');
            }
          }}
          accessibilityRole="button"
          style={({ pressed }) => pressed && styles.pressed}
        >
          <Card style={styles.nextCard}>
            <View style={styles.nextText}>
              <ThemedText variant="heading" numberOfLines={2}>
                {nextRecommendation
                  ? nextRecommendation.title
                  : daily.hasEnoughData
                    ? 'All caught up for now'
                    : 'Link LeetCode to unlock suggestions'}
              </ThemedText>
              <ThemedText variant="small" themeColor="muted" numberOfLines={2}>
                {nextRecommendation
                  ? nextRecommendation.explanation
                  : 'Recommendations stay grounded in your synced LeetCode history.'}
              </ThemedText>
            </View>
            <ArrowRight size={17} color={theme.strong} strokeWidth={1.75} />
          </Card>
        </Pressable>
      </View>

      {/* ── Recent accepted ──────────────────────────────────────────── */}
      {summary.recentActivity.length > 0 ? (
        <View style={styles.section}>
          <SectionHeader
            title="Recent accepted"
            trailing={
              <Pressable onPress={() => router.push('/practice')} accessibilityRole="link">
                <ThemedText variant="smallBold" themeColor="muted">
                  Practice
                </ThemedText>
              </Pressable>
            }
          />
          <Card padded={false}>
            {summary.recentActivity.slice(0, 4).map((item, index) => (
              <ListRow
                key={item.id}
                divider={index > 0}
                onPress={item.url ? () => void Linking.openURL(item.url as string) : undefined}
                accessibilityRole={item.url ? 'link' : 'text'}
                title={
                  <ThemedText variant="heading" numberOfLines={1}>
                    {item.title}
                  </ThemedText>
                }
                subtitle={
                  <ThemedText variant="small" themeColor="muted">
                    {formatShortTime(item.submittedAt)}
                  </ThemedText>
                }
                trailing={
                  item.url ? (
                    <ExternalLink size={14} color={theme.muted} strokeWidth={1.75} />
                  ) : undefined
                }
              />
            ))}
          </Card>
        </View>
      ) : null}

      {/* ── Next contest ─────────────────────────────────────────────── */}
      {nextContest ? (
        <View style={styles.section}>
          <SectionHeader
            title="Next contest"
            trailing={
              <Pressable onPress={() => router.push('/contests')} accessibilityRole="link">
                <ThemedText variant="smallBold" themeColor="muted">
                  Schedule
                </ThemedText>
              </Pressable>
            }
          />
          <Card padded={false}>
            <ListRow
              onPress={() => router.push('/contests')}
              title={
                <ThemedText variant="heading" numberOfLines={1}>
                  {nextContest.name}
                </ThemedText>
              }
              subtitle={
                <View style={styles.inlineMeta}>
                  <PlatformBadge platform="leetcode" size="sm" />
                  <ThemedText variant="small" themeColor="muted">
                    {formatLocalStartShort(nextContest.startAtUtc)}
                  </ThemedText>
                </View>
              }
              trailing={<ChevronRight size={15} color={theme.muted} strokeWidth={1.75} />}
            />
          </Card>
        </View>
      ) : null}

      {/* ── Checklist (sample — mirrors Schedule checklist card) ─────── */}
      {missionQuery.data ? <ChecklistCard summary={missionQuery.data} /> : null}

      {lcError ? (
        <ThemedText variant="small" themeColor="danger">
          {lcError}
        </ThemedText>
      ) : null}
    </ScreenContainer>
  );
}

function ChecklistCard({ summary }: { summary: HomeSummary }) {
  const theme = useTheme();
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const doneCount = summary.mission.filter((task) => isDone(task, overrides)).length;

  const toggleTask = (task: MissionTask) => {
    setOverrides((current) => ({ ...current, [task.id]: !isDone(task, current) }));
  };

  return (
    <View style={styles.section}>
      <SectionHeader
        title="Checklist"
        trailing={
          <ThemedText variant="code" themeColor="muted">
            {doneCount}/{summary.mission.length}
          </ThemedText>
        }
      />
      <Card padded={false}>
        {summary.mission.map((task, index) => {
          const done = isDone(task, overrides);
          return (
            <View key={task.id}>
              {index > 0 ? <Divider inset={48} /> : null}
              <Pressable
                onPress={() => toggleTask(task)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: done }}
                style={({ pressed }) => [styles.checkRow, pressed && styles.pressed]}
              >
                <View
                  style={[
                    styles.checkCircle,
                    {
                      backgroundColor: done ? theme.accentBlue : 'transparent',
                      borderColor: done ? theme.accentBlue : theme.muted,
                    },
                  ]}
                >
                  {done ? <Check size={12} color="#FFFFFF" strokeWidth={2.5} /> : null}
                </View>
                <View style={styles.checkText}>
                  <ThemedText
                    variant="default"
                    style={
                      done ? { textDecorationLine: 'line-through', color: theme.muted } : undefined
                    }
                    numberOfLines={1}
                  >
                    {task.title}
                  </ThemedText>
                  <ThemedText variant="small" themeColor="muted" numberOfLines={1}>
                    {task.detail} · {task.minutes}m
                  </ThemedText>
                </View>
              </Pressable>
            </View>
          );
        })}
      </Card>
    </View>
  );
}

function isDone(task: MissionTask, overrides: Record<string, boolean>): boolean {
  return overrides[task.id] ?? task.done;
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    paddingTop: Spacing.two,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  weekBlock: {
    gap: 10,
  },
  weekStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 4,
  },
  dayCol: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
    paddingVertical: 8,
  },
  goalHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  goalBar: {
    marginTop: 12,
    marginBottom: 16,
  },
  tileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: 1,
    paddingTop: 14,
  },
  statTile: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  statDivider: {
    width: 1,
    height: 28,
  },
  section: {
    gap: 10,
  },
  nextCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  nextText: {
    flex: 1,
    gap: 3,
  },
  inlineMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  checkCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkText: {
    flex: 1,
    gap: 1,
  },
  pressed: {
    opacity: 0.65,
  },
});
