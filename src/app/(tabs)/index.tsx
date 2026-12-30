import { useQuery } from '@tanstack/react-query';
import { Circle, CircleCheck, Flame, ListChecks, Trophy } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { CodeforcesCard } from '@/components/codeforces-card';
import { PlatformBadge } from '@/components/platform-badge';
import { ProgressBar } from '@/components/progress-bar';
import { ScreenContainer } from '@/components/screen-container';
import { SectionHeader } from '@/components/section-header';
import { StatCard } from '@/components/stat-card';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, withAlpha } from '@/constants/theme';
import { HOME_SUMMARY_FIXTURE } from '@/fixtures/home';
import { useTheme } from '@/hooks/use-theme';
import type { HomeSummary, MissionTask } from '@/types';

export default function HomeScreen() {
  const now = new Date();

  const query = useQuery({
    queryKey: ['home-summary'],
    queryFn: async (): Promise<HomeSummary> => HOME_SUMMARY_FIXTURE,
  });

  return (
    <ScreenContainer title={greeting(now)} subtitle={formatDate(now)}>
      {query.isPending ? (
        <LoadingState label="Loading your dashboard…" />
      ) : query.isError ? (
        <ErrorState
          message="Your local dashboard could not be read."
          onRetry={() => query.refetch()}
        />
      ) : query.data ? (
        <HomeContent summary={query.data} />
      ) : (
        <EmptyState
          title="Nothing tracked yet"
          description="Solve your first problem to start building your CodeClimb dashboard."
        />
      )}
    </ScreenContainer>
  );
}

function HomeContent({ summary }: { summary: HomeSummary }) {
  const theme = useTheme();
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});

  const card = [
    styles.card,
    { backgroundColor: theme.backgroundElement, borderColor: theme.border },
  ];

  const doneCount = summary.mission.filter((task) => isDone(task, overrides)).length;
  const weeklyTotal = summary.platforms.reduce((sum, stat) => sum + stat.solvedThisWeek, 0);

  const toggleTask = (task: MissionTask) => {
    setOverrides((current) => ({ ...current, [task.id]: !isDone(task, current) }));
  };

  return (
    <>
      <View style={styles.section}>
        <SectionHeader title="Codeforces (live)" subtitle="Cached locally · tap Refresh to sync" />
        <CodeforcesCard compact />
      </View>

      <View style={styles.section}>
        <SectionHeader
          title="Overview (sample data)"
          subtitle="Placeholder stats until all platforms sync"
        />
        <View style={styles.statRow}>
          <StatCard
            label="Total solved"
            value={String(summary.totalSolved)}
            hint={`Sample · +${weeklyTotal} this week`}
            icon={ListChecks}
          />
          <StatCard
            label="Current streak"
            value={`${summary.streakDays}d`}
            hint={`Sample · Best ${summary.longestStreak} days`}
            icon={Flame}
            iconColor={theme.warning}
          />
        </View>
      </View>

      <View style={styles.section}>
        <SectionHeader
          title="Platforms (sample data)"
          subtitle="Placeholder progress across 3 judges"
        />
        <View style={card}>
          {summary.platforms.map((stat, index) => (
            <View
              key={stat.platform}
              style={index > 0 && [styles.divider, { borderTopColor: theme.border }]}
            >
              <View style={styles.platformHead}>
                <PlatformBadge platform={stat.platform} size="sm" />
                <ThemedText variant="smallBold">
                  {stat.solved}
                  <ThemedText variant="small" themeColor="textMuted">
                    {' / '}
                    {stat.total}
                  </ThemedText>
                </ThemedText>
              </View>
              <ProgressBar
                value={stat.solved}
                max={stat.total}
                color={theme[stat.platform]}
                height={6}
                label={`${stat.solvedThisWeek} solved this week`}
              />
            </View>
          ))}
        </View>
      </View>

      <View style={styles.section}>
        <SectionHeader
          title="Today’s mission"
          subtitle={`${doneCount} of ${summary.mission.length} completed`}
        />
        <ProgressBar
          value={doneCount}
          max={summary.mission.length}
          trailingLabel={`${Math.round((doneCount / Math.max(summary.mission.length, 1)) * 100)}%`}
        />
        <View style={card}>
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
    </>
  );
}

function isDone(task: MissionTask, overrides: Record<string, boolean>): boolean {
  return overrides[task.id] ?? task.done;
}

function greeting(date: Date): string {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function formatDate(date: Date): string {
  return date.toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

const styles = StyleSheet.create({
  statRow: {
    flexDirection: 'row',
    gap: Spacing.three,
  },
  section: {
    gap: Spacing.three,
  },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.lg,
    overflow: 'hidden',
    padding: Spacing.three,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: Spacing.three,
    paddingTop: Spacing.two,
  },
  platformHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    marginBottom: Spacing.two,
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
