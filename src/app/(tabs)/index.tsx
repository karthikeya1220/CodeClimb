import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ArrowUpRight, ChevronRight, ExternalLink, Trophy } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { computeLeetCodeProgress } from '@/analytics/engine';
import { LeetCodeCard } from '@/components/leetcode-card';
import { ListRow } from '@/components/list-row';
import { Metric, MetricRow } from '@/components/metric';
import { PlatformBadge } from '@/components/platform-badge';
import { ProgressBar } from '@/components/progress-bar';
import { ProgressRing } from '@/components/progress-ring';
import { ScreenContainer } from '@/components/screen-container';
import { SectionHeader } from '@/components/section-header';
import { Card } from '@/components/surface';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, withAlpha } from '@/constants/theme';
import { HOME_SUMMARY_FIXTURE } from '@/fixtures/home';
import { useTheme } from '@/hooks/use-theme';
import { classifyContestPhase } from '@/platforms/contests/normalize';
import { buildLeetCodeHomeSummary, type DataFreshness } from '@/platforms/summary';
import { buildDailyRecommendations } from '@/recommendations/engine';
import { useContestsStore } from '@/store/contests';
import { useDataStore } from '@/store/data';
import { useLeetCodeStore } from '@/store/leetcode';
import { useSettingsStore } from '@/store/settings';
import type { HomeSummary, MissionTask } from '@/types';

const FRESHNESS_LABEL: Record<DataFreshness, string> = {
  not_linked: 'Not linked',
  empty: 'Pending sync',
  fresh: 'Fresh',
  cached: 'Cached',
  error: 'Error',
};

function formatDate(date: Date): string {
  return date.toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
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
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function greetingFor(hour: number): string {
  if (hour < 5) return 'Good evening';
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export default function HomeScreen() {
  const now = useMemo(() => new Date(), []);
  const nowMs = useMemo(() => now.getTime(), [now]);
  const theme = useTheme();

  const profile = useDataStore((state) => state.profile);
  const accounts = useDataStore((state) => state.accounts);
  const dailyGoal = useSettingsStore((state) => state.settings.dailyGoal);

  const lcSnapshot = useLeetCodeStore((state) => state.snapshot);
  const lcFromCache = useLeetCodeStore((state) => state.fromCache);
  const lcError = useLeetCodeStore((state) => state.error);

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

  const firstName = profile?.displayName?.split(' ')[0] ?? null;
  const eyebrow = formatDate(now);
  const title = `${greetingFor(now.getHours())}${firstName ? `, ${firstName}` : ''}.`;

  const solvedToday = daily.solvedTodayCount;
  const goalProgress = solvedToday !== null ? solvedToday / Math.max(dailyGoal, 1) : 0;

  const activity = progress.activity;
  const streakValue = activity.hasSubmissionData ? `${activity.currentStreakDays ?? 0}d` : '—';
  const streakHint = activity.hasSubmissionData
    ? `Best ${activity.longestStreakDays ?? 0}d`
    : 'Sync to track';
  const weekValue = activity.hasSubmissionData ? `${activity.weeklyUniqueSolved ?? 0}` : '—';
  const weekHint = activity.hasSubmissionData ? 'unique solved' : 'No feed yet';
  const ratingValue = summary.contestRating !== null ? String(summary.contestRating) : '—';
  const ratingHint =
    summary.contestGlobalRanking !== null
      ? `#${summary.contestGlobalRanking.toLocaleString()}`
      : summary.linked
        ? 'Unrated'
        : 'Not linked';

  const nextRecommendation = daily.recommendations[0] ?? null;
  const showDifficultySplit =
    summary.linked && summary.solvedTotal !== null && summary.solvedTotal > 0;

  return (
    <ScreenContainer
      tabBarSpace
      header={
        <View style={styles.header}>
          <View style={styles.headerText}>
            <ThemedText variant="eyebrow" themeColor="textMuted" style={styles.uppercase}>
              {eyebrow}
            </ThemedText>
            <ThemedText variant="hero">{title}</ThemedText>
          </View>
          <Pressable
            onPress={() => router.push('/accounts')}
            accessibilityRole="button"
            accessibilityLabel={
              summary.linked
                ? `LeetCode linked as @${summary.username}. Manage account.`
                : 'Link LeetCode account.'
            }
            style={({ pressed }) => [
              styles.statusChip,
              {
                backgroundColor: theme.backgroundElement,
                borderColor: theme.border,
              },
              pressed && styles.pressed,
            ]}
          >
            <View
              style={[
                styles.statusDot,
                { backgroundColor: summary.linked ? theme.leetcode : theme.textMuted },
              ]}
            />
            <ThemedText variant="smallBold" themeColor="textSecondary">
              {summary.linked ? FRESHNESS_LABEL[summary.freshness] : 'Link LeetCode'}
            </ThemedText>
          </Pressable>
        </View>
      }
    >
      {/* ── Today's practice ─────────────────────────────────────────── */}
      <Card elevation>
        <View style={styles.todayRow}>
          <ProgressRing progress={goalProgress} size={84} strokeWidth={7}>
            <ThemedText variant="display">{solvedToday ?? '—'}</ThemedText>
            <ThemedText variant="small" themeColor="textMuted">
              of {dailyGoal}
            </ThemedText>
          </ProgressRing>

          <View style={styles.todayText}>
            <ThemedText variant="eyebrow" themeColor="textMuted" style={styles.uppercase}>
              {"Today's practice"}
            </ThemedText>
            <ThemedText variant="subtitle">
              {solvedToday !== null ? `${solvedToday} of ${dailyGoal} solved` : 'Goal not tracked'}
            </ThemedText>
            <ProgressBar value={solvedToday ?? 0} max={Math.max(dailyGoal, 1)} />
            <ThemedText variant="small" themeColor="textSecondary">
              {solvedToday !== null
                ? 'From your latest synced LeetCode accepted submissions.'
                : 'Link and sync LeetCode to track daily progress.'}
            </ThemedText>
          </View>
        </View>

        <View style={[styles.todayDivider, { borderTopColor: theme.divider }]}>
          <MetricRow>
            <Metric
              label="Streak"
              value={streakValue}
              hint={streakHint}
              tone={activity.currentStreakDays ? theme.text : undefined}
            />
            <Metric label="This week" value={weekValue} hint={weekHint} />
            <Metric label="Rating" value={ratingValue} hint={ratingHint} />
          </MetricRow>
        </View>
      </Card>

      {/* ── Next action ──────────────────────────────────────────────── */}
      <NextAction recommendation={nextRecommendation} hasData={daily.hasEnoughData} />

      {/* ── Difficulty split ─────────────────────────────────────────── */}
      {showDifficultySplit && summary.solvedTotal !== null ? (
        <View style={styles.section}>
          <SectionHeader
            title="Solved breakdown"
            trailing={
              <Pressable
                onPress={() => router.push('/progress')}
                accessibilityRole="link"
                style={({ pressed }) => pressed && styles.pressed}
              >
                <ThemedText variant="smallBold" themeColor="textSecondary">
                  Progress
                </ThemedText>
              </Pressable>
            }
          />
          <Card>
            <View style={styles.barStack}>
              <ProgressBar
                value={summary.solvedEasy ?? 0}
                max={Math.max(summary.solvedTotal, 1)}
                color={theme.easy}
                label="Easy"
                trailingLabel={String(summary.solvedEasy ?? 0)}
              />
              <ProgressBar
                value={summary.solvedMedium ?? 0}
                max={Math.max(summary.solvedTotal, 1)}
                color={theme.medium}
                label="Medium"
                trailingLabel={String(summary.solvedMedium ?? 0)}
              />
              <ProgressBar
                value={summary.solvedHard ?? 0}
                max={Math.max(summary.solvedTotal, 1)}
                color={theme.hard}
                label="Hard"
                trailingLabel={String(summary.solvedHard ?? 0)}
              />
            </View>
          </Card>
        </View>
      ) : null}

      {/* ── Recent accepted ──────────────────────────────────────────── */}
      <View style={styles.section}>
        <SectionHeader
          title="Recent accepted"
          subtitle="Latest solves from your LeetCode feed"
          trailing={
            <Pressable
              onPress={() => router.push('/practice')}
              accessibilityRole="link"
              style={({ pressed }) => pressed && styles.pressed}
            >
              <ThemedText variant="smallBold" themeColor="textSecondary">
                Practice
              </ThemedText>
            </Pressable>
          }
        />
        {summary.recentActivity.length === 0 ? (
          <Card>
            <ThemedText variant="small" themeColor="textSecondary">
              {summary.linked
                ? 'No recent accepted submissions in your latest sync.'
                : 'Link your LeetCode username to see recent accepted submissions here.'}
            </ThemedText>
          </Card>
        ) : (
          <Card padded={false}>
            {summary.recentActivity.map((item, index) => (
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
                  <View style={styles.rowTitle}>
                    <PlatformBadge platform="leetcode" size="sm" />
                    <ThemedText variant="small" themeColor="textMuted">
                      {formatShortTime(item.submittedAt)}
                    </ThemedText>
                  </View>
                }
                trailing={
                  item.url ? (
                    <ExternalLink size={15} color={theme.textMuted} strokeWidth={1.75} />
                  ) : undefined
                }
              />
            ))}
          </Card>
        )}
      </View>

      {/* ── Next contest ─────────────────────────────────────────────── */}
      {nextContest ? (
        <View style={styles.section}>
          <SectionHeader
            title="Next contest"
            trailing={
              <Pressable
                onPress={() => router.push('/contests')}
                accessibilityRole="link"
                style={({ pressed }) => pressed && styles.pressed}
              >
                <ThemedText variant="smallBold" themeColor="textSecondary">
                  All contests
                </ThemedText>
              </Pressable>
            }
          />
          <Card padded={false}>
            <ListRow
              onPress={() => router.push('/contests')}
              leading={<Trophy size={18} color={theme.textSecondary} strokeWidth={1.75} />}
              title={
                <ThemedText variant="heading" numberOfLines={2}>
                  {nextContest.name}
                </ThemedText>
              }
              subtitle={
                <View style={styles.rowTitle}>
                  <PlatformBadge platform="leetcode" size="sm" />
                  <ThemedText variant="small" themeColor="textMuted">
                    {formatLocalStartShort(nextContest.startAtUtc)}
                  </ThemedText>
                </View>
              }
              trailing={<ChevronRight size={16} color={theme.textMuted} strokeWidth={2} />}
            />
          </Card>
        </View>
      ) : null}

      {/* ── Daily checklist (sample) ─────────────────────────────────── */}
      {missionQuery.data ? <SampleMissionSection summary={missionQuery.data} /> : null}

      {/* ── LeetCode sync card ───────────────────────────────────────── */}
      <View style={styles.section}>
        <SectionHeader title="Account sync" subtitle="Fetch latest public LeetCode statistics" />
        <LeetCodeCard compact />
      </View>
    </ScreenContainer>
  );
}

function NextAction({
  recommendation,
  hasData,
}: {
  recommendation: ReturnType<typeof buildDailyRecommendations>['recommendations'][number] | null;
  hasData: boolean;
}) {
  const theme = useTheme();

  if (!recommendation) {
    return (
      <Card tone="inverted" style={styles.nextCard}>
        <ThemedText variant="eyebrow" themeColor="inverseMuted">
          Up next
        </ThemedText>
        <ThemedText variant="subtitle" themeColor="inverse">
          {hasData ? 'You are all caught up' : 'Link LeetCode to get started'}
        </ThemedText>
        <ThemedText variant="small" themeColor="inverseSecondary">
          {hasData
            ? 'New recommendations appear once fresh accepted submissions sync.'
            : 'Recommendations are derived deterministically from your own LeetCode history.'}
        </ThemedText>
        <Pressable
          onPress={() => router.push('/practice')}
          accessibilityRole="button"
          style={({ pressed }) => [styles.nextAction, pressed && styles.pressed]}
        >
          <ThemedText variant="smallBold" themeColor="inverse">
            Open Practice
          </ThemedText>
          <ArrowUpRight size={15} color={theme.inverse} strokeWidth={2} />
        </Pressable>
      </Card>
    );
  }

  const isEvidence = recommendation.confidence === 'evidence';

  return (
    <Card tone="inverted" style={styles.nextCard}>
      <View style={styles.nextHeader}>
        <ThemedText variant="eyebrow" themeColor="inverseMuted">
          Recommended next
        </ThemedText>
        <ThemedText variant="smallBold" themeColor="inverseMuted">
          {isEvidence ? 'Evidence' : 'Guidance'}
        </ThemedText>
      </View>

      <Pressable
        disabled={!recommendation.problemUrl}
        onPress={() => {
          if (recommendation.problemUrl) {
            void Linking.openURL(recommendation.problemUrl);
          }
        }}
        accessibilityRole={recommendation.problemUrl ? 'link' : 'text'}
        style={({ pressed }) => [
          styles.nextBody,
          pressed && recommendation.problemUrl && styles.pressed,
        ]}
      >
        <ThemedText variant="subtitle" themeColor="inverse" numberOfLines={2}>
          {recommendation.title}
        </ThemedText>
        <ThemedText variant="small" themeColor="inverseSecondary" numberOfLines={3}>
          {recommendation.explanation}
        </ThemedText>
      </Pressable>

      <View style={styles.nextFooter}>
        <View style={styles.rowTitle}>
          {recommendation.difficultyLabel ? (
            <ThemedText variant="smallBold" themeColor="inverseSecondary">
              {recommendation.difficultyLabel}
            </ThemedText>
          ) : null}
        </View>
        <Pressable
          onPress={() => {
            if (recommendation.problemUrl) {
              void Linking.openURL(recommendation.problemUrl);
            } else {
              router.push('/practice');
            }
          }}
          accessibilityRole="button"
          style={({ pressed }) => [styles.openRow, pressed && styles.pressed]}
        >
          <ThemedText variant="smallBold" themeColor="inverse">
            {recommendation.problemUrl ? 'Open' : 'Practice'}
          </ThemedText>
          <ArrowUpRight size={15} color={theme.inverse} strokeWidth={2} />
        </Pressable>
      </View>
    </Card>
  );
}

function SampleMissionSection({ summary }: { summary: HomeSummary }) {
  const theme = useTheme();
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const doneCount = summary.mission.filter((task) => isDone(task, overrides)).length;

  const toggleTask = (task: MissionTask) => {
    setOverrides((current) => ({ ...current, [task.id]: !isDone(task, current) }));
  };

  return (
    <View style={styles.section}>
      <SectionHeader
        title="Daily checklist"
        subtitle="Sample routine"
        trailing={
          <ThemedText variant="smallBold" themeColor="textMuted">
            {doneCount}/{summary.mission.length}
          </ThemedText>
        }
      />
      <Card padded={false}>
        {summary.mission.map((task, index) => {
          const done = isDone(task, overrides);
          return (
            <ListRow
              key={task.id}
              divider={index > 0}
              onPress={() => toggleTask(task)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: done }}
              leading={
                <View
                  style={[
                    styles.check,
                    {
                      borderColor: done ? theme.success : theme.borderStrong,
                      backgroundColor: done ? withAlpha(theme.success, 0.12) : 'transparent',
                    },
                  ]}
                >
                  {done ? (
                    <ThemedText variant="smallBold" style={{ color: theme.success }}>
                      ✓
                    </ThemedText>
                  ) : null}
                </View>
              }
              title={
                <ThemedText
                  variant="heading"
                  style={
                    done
                      ? { textDecorationLine: 'line-through', color: theme.textMuted }
                      : undefined
                  }
                  numberOfLines={1}
                >
                  {task.title}
                </ThemedText>
              }
              subtitle={
                <ThemedText variant="small" themeColor="textSecondary" numberOfLines={1}>
                  {task.detail} · {task.minutes}m
                </ThemedText>
              }
            />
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
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.three,
    paddingTop: Spacing.three,
  },
  headerText: {
    flex: 1,
    gap: Spacing.one,
  },
  uppercase: {
    textTransform: 'uppercase',
  },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.pill,
    paddingVertical: 7,
    paddingHorizontal: 12,
    marginTop: 2,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  section: {
    gap: Spacing.stack,
  },
  barStack: {
    gap: Spacing.stack,
  },
  todayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.four,
  },
  todayText: {
    flex: 1,
    gap: Spacing.two,
    minWidth: 0,
  },
  todayDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.three,
    marginTop: Spacing.half,
  },
  rowTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    flexShrink: 1,
  },
  nextCard: {
    gap: Spacing.two,
  },
  nextHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  nextBody: {
    gap: Spacing.one,
  },
  nextFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    marginTop: Spacing.one,
  },
  nextAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    marginTop: Spacing.two,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: Radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.28)',
  },
  openRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  check: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: StyleSheet.hairlineWidth + 0.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.62,
  },
});
