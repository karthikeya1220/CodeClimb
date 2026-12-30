import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Circle, CircleCheck, ExternalLink, Trophy } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { CodeChefCard } from '@/components/codechef-card';
import { CodeforcesCard } from '@/components/codeforces-card';
import { LeetCodeCard } from '@/components/leetcode-card';
import { PlatformBadge } from '@/components/platform-badge';
import { ProgressBar } from '@/components/progress-bar';
import { ScreenContainer } from '@/components/screen-container';
import { SectionHeader } from '@/components/section-header';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, withAlpha } from '@/constants/theme';
import { HOME_SUMMARY_FIXTURE } from '@/fixtures/home';
import { useTheme } from '@/hooks/use-theme';
import { buildUnifiedDashboard, type PlatformFreshness } from '@/platforms/summary';
import { useCodeChefStore } from '@/store/codechef';
import { useCodeforcesStore } from '@/store/codeforces';
import { useDataStore } from '@/store/data';
import { useLeetCodeStore } from '@/store/leetcode';
import type { HomeSummary, MissionTask } from '@/types';

const FRESHNESS_LABEL: Record<PlatformFreshness, string> = {
  not_linked: 'Not linked',
  empty: 'Not synced',
  fresh: 'Fresh',
  cached: 'Cached',
  error: 'Refresh failed',
  manual: 'Manual',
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

function greeting(date: Date): string {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function HomeScreen() {
  const now = new Date();
  const theme = useTheme();

  const profile = useDataStore((state) => state.profile);
  const accounts = useDataStore((state) => state.accounts);

  const cfSnapshot = useCodeforcesStore((state) => state.snapshot);
  const cfFromCache = useCodeforcesStore((state) => state.fromCache);
  const cfError = useCodeforcesStore((state) => state.error);

  const lcSnapshot = useLeetCodeStore((state) => state.snapshot);
  const lcFromCache = useLeetCodeStore((state) => state.fromCache);
  const lcError = useLeetCodeStore((state) => state.error);

  const ccSnapshot = useCodeChefStore((state) => state.snapshot);
  const ccError = useCodeChefStore((state) => state.error);

  const summary = useMemo(
    () =>
      buildUnifiedDashboard({
        accounts,
        codeforces: { snapshot: cfSnapshot, fromCache: cfFromCache, error: cfError },
        leetcode: { snapshot: lcSnapshot, fromCache: lcFromCache, error: lcError },
        codechef: { snapshot: ccSnapshot, error: ccError },
      }),
    [
      accounts,
      cfSnapshot,
      cfFromCache,
      cfError,
      lcSnapshot,
      lcFromCache,
      lcError,
      ccSnapshot,
      ccError,
    ],
  );

  const missionQuery = useQuery({
    queryKey: ['home-summary'],
    queryFn: async (): Promise<HomeSummary> => HOME_SUMMARY_FIXTURE,
  });

  const subtitle = profile?.displayName
    ? `${profile.displayName} · ${formatDate(now)}`
    : formatDate(now);

  const card = [
    styles.card,
    { backgroundColor: theme.backgroundElement, borderColor: theme.border },
  ];

  const lcRow = summary.platforms.find((row) => row.platform === 'leetcode');
  const showLeetCodeBreakdown = lcRow?.linked && lcSnapshot !== null && lcSnapshot.solved.total > 0;

  return (
    <ScreenContainer title={greeting(now)} subtitle={subtitle}>
      {/* A. Overview */}
      <View style={styles.section}>
        <SectionHeader
          title="Overview"
          subtitle={`${summary.linkedCount} of ${summary.totalPlatforms} platforms linked`}
        />
        <View style={card}>
          <View style={styles.overviewHeader}>
            <ThemedText variant="small" themeColor="textSecondary" style={styles.flex1}>
              Ratings and solved counts are kept separate per platform so metrics stay accurate.
            </ThemedText>
            <Pressable
              onPress={() => router.push('/accounts')}
              accessibilityRole="button"
              style={({ pressed }) => [styles.manageLink, pressed && styles.pressed]}
            >
              <ThemedText variant="smallBold" themeColor="accent">
                Manage
              </ThemedText>
            </Pressable>
          </View>
          <View style={styles.overviewRow}>
            {summary.platforms.map((row) => {
              const toneColor =
                row.freshness === 'fresh'
                  ? theme.success
                  : row.freshness === 'error'
                    ? theme.danger
                    : row.freshness === 'cached'
                      ? theme.warning
                      : row.freshness === 'manual'
                        ? theme.accent
                        : theme.textMuted;
              return (
                <View key={row.platform} style={styles.overviewItem}>
                  <PlatformBadge platform={row.platform} size="sm" />
                  <ThemedText variant="smallBold" style={{ color: toneColor }}>
                    {FRESHNESS_LABEL[row.freshness]}
                  </ThemedText>
                </View>
              );
            })}
          </View>
        </View>
      </View>

      {/* B. Individual Platform Statistics */}
      <View style={styles.section}>
        <SectionHeader
          title="Platform statistics"
          subtitle="Live, cached, and manual data labeled per judge"
        />
        <CodeforcesCard compact />
        <LeetCodeCard compact />
        <CodeChefCard compact />
      </View>

      {/* C. Difficulty Breakdown (LeetCode only — compatible scale) */}
      {showLeetCodeBreakdown && lcSnapshot ? (
        <View style={styles.section}>
          <SectionHeader
            title="LeetCode difficulty breakdown"
            subtitle={`${lcSnapshot.solved.total} solved · kept separate from other judges`}
          />
          <View style={card}>
            <ProgressBar
              value={lcSnapshot.solved.easy}
              max={Math.max(lcSnapshot.solved.total, 1)}
              color={theme.success}
              height={6}
              label={`Easy: ${lcSnapshot.solved.easy}`}
            />
            <View style={styles.spacer}>
              <ProgressBar
                value={lcSnapshot.solved.medium}
                max={Math.max(lcSnapshot.solved.total, 1)}
                color={theme.warning}
                height={6}
                label={`Medium: ${lcSnapshot.solved.medium}`}
              />
            </View>
            <View style={styles.spacer}>
              <ProgressBar
                value={lcSnapshot.solved.hard}
                max={Math.max(lcSnapshot.solved.total, 1)}
                color={theme.danger}
                height={6}
                label={`Hard: ${lcSnapshot.solved.hard}`}
              />
            </View>
          </View>
        </View>
      ) : null}

      {/* D. Recent Activity */}
      <View style={styles.section}>
        <SectionHeader
          title="Recent activity"
          subtitle="Accepted submissions where available (no fabricated CodeChef feed)"
        />
        {summary.recentActivity.length === 0 ? (
          <View style={card}>
            <ThemedText variant="small" themeColor="textSecondary">
              No synced submissions yet. Link and refresh Codeforces or LeetCode to see recent
              accepted problems here.
            </ThemedText>
          </View>
        ) : (
          <View style={card}>
            {summary.recentActivity.map((item, index) => (
              <Pressable
                key={item.id}
                disabled={!item.url}
                onPress={() => {
                  if (item.url) {
                    void Linking.openURL(item.url);
                  }
                }}
                accessibilityRole={item.url ? 'link' : 'text'}
                style={({ pressed }) => [
                  styles.activityRow,
                  index > 0 && [styles.divider, { borderTopColor: theme.border }],
                  pressed && item.url && styles.pressed,
                ]}
              >
                <PlatformBadge platform={item.platform} size="sm" />
                <View style={styles.taskBody}>
                  <ThemedText variant="smallBold" numberOfLines={1}>
                    {item.title}
                  </ThemedText>
                  <ThemedText variant="small" themeColor="textMuted">
                    {formatShortTime(item.submittedAt)}
                    {item.meta ? ` · ${item.meta}` : ''}
                  </ThemedText>
                </View>
                {item.url ? (
                  <ExternalLink size={14} color={theme.textMuted} strokeWidth={2.25} />
                ) : null}
              </Pressable>
            ))}
          </View>
        )}
      </View>

      {/* E. Data Freshness */}
      <View style={styles.section}>
        <SectionHeader title="Data freshness" subtitle="Last successful update per platform" />
        <View style={card}>
          {summary.platforms.map((row, index) => (
            <View
              key={row.platform}
              style={[
                styles.freshnessRow,
                index > 0 && [styles.divider, { borderTopColor: theme.border }],
              ]}
            >
              <PlatformBadge platform={row.platform} size="sm" />
              <View style={styles.freshnessMeta}>
                <ThemedText variant="smallBold">{FRESHNESS_LABEL[row.freshness]}</ThemedText>
                <ThemedText variant="small" themeColor="textMuted">
                  {row.lastUpdatedAt ? formatShortTime(row.lastUpdatedAt) : 'No data yet'}
                </ThemedText>
              </View>
            </View>
          ))}
        </View>
      </View>

      {/* Sample daily mission checklist from Task 001 (clearly labeled) */}
      {missionQuery.data ? <SampleMissionSection summary={missionQuery.data} /> : null}

      <View style={styles.section}>
        <SectionHeader title="Upcoming contest" />
        <View style={[card, styles.contestCard]}>
          <View style={[styles.iconChip, { backgroundColor: withAlpha(theme.accent, 0.15) }]}>
            <Trophy size={18} color={theme.accent} strokeWidth={2.25} />
          </View>
          <View style={styles.contestBody}>
            <ThemedText variant="heading">No contests synced yet</ThemedText>
            <ThemedText variant="small" themeColor="textSecondary">
              Contest schedules will appear here once the contest feed is connected in a later
              milestone.
            </ThemedText>
          </View>
        </View>
      </View>
    </ScreenContainer>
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
        title="Today’s mission (sample data)"
        subtitle={`${doneCount} of ${summary.mission.length} completed`}
      />
      <ProgressBar
        value={doneCount}
        max={summary.mission.length}
        trailingLabel={`${Math.round((doneCount / Math.max(summary.mission.length, 1)) * 100)}%`}
      />
      <View
        style={[
          styles.card,
          { backgroundColor: theme.backgroundElement, borderColor: theme.border },
        ]}
      >
        {summary.mission.map((task, index) => {
          const done = isDone(task, overrides);
          return (
            <Pressable
              key={task.id}
              onPress={() => toggleTask(task)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: done }}
              style={({ pressed }) => [
                styles.taskRow,
                index > 0 && [styles.divider, { borderTopColor: theme.border }],
                pressed && styles.pressed,
              ]}
            >
              {done ? (
                <CircleCheck size={20} color={theme.success} strokeWidth={2.25} />
              ) : (
                <Circle size={20} color={theme.textMuted} strokeWidth={2} />
              )}
              <View style={styles.taskBody}>
                <ThemedText variant="heading" style={done && styles.struck}>
                  {task.title}
                </ThemedText>
                <ThemedText variant="small" themeColor="textSecondary">
                  {task.detail} · {task.minutes} min
                </ThemedText>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function isDone(task: MissionTask, overrides: Record<string, boolean>): boolean {
  return overrides[task.id] ?? task.done;
}

const styles = StyleSheet.create({
  section: {
    gap: Spacing.three,
  },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.lg,
    overflow: 'hidden',
    padding: Spacing.three,
    gap: Spacing.two,
  },
  overviewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  overviewRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  overviewItem: {
    flex: 1,
    gap: Spacing.one,
    alignItems: 'flex-start',
  },
  manageLink: {
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.two,
  },
  flex1: {
    flex: 1,
  },
  spacer: {
    marginTop: Spacing.one,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: Spacing.two,
    paddingTop: Spacing.two,
  },
  activityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  freshnessRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  freshnessMeta: {
    alignItems: 'flex-end',
    gap: 2,
  },
  taskRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.two,
  },
  taskBody: {
    flex: 1,
    gap: 2,
  },
  struck: {
    textDecorationLine: 'line-through',
  },
  pressed: {
    opacity: 0.65,
  },
  contestCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.three,
  },
  iconChip: {
    width: 36,
    height: 36,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contestBody: {
    flex: 1,
    gap: Spacing.half,
  },
});
