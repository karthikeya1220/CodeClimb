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
import { Radius } from '@/constants/theme';
import { HOME_SUMMARY_FIXTURE } from '@/fixtures/home';
import { useTheme } from '@/hooks/use-theme';
import { buildUnifiedDashboard, type PlatformFreshness } from '@/platforms/summary';
import { useCodeChefStore } from '@/store/codechef';
import { useCodeforcesStore } from '@/store/codeforces';
import { useDataStore } from '@/store/data';
import { useLeetCodeStore } from '@/store/leetcode';
import type { HomeSummary, MissionTask } from '@/types';

const FRESHNESS_LABEL: Record<PlatformFreshness, string> = {
  not_linked: 'Unlinked',
  empty: 'Pending',
  fresh: 'Fresh',
  cached: 'Cached',
  error: 'Error',
  manual: 'Manual',
};

function formatDate(date: Date): string {
  return date.toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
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
    <ScreenContainer
      title="Overview"
      subtitle={subtitle}
      trailing={
        <Pressable
          onPress={() => router.push('/accounts')}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.manageBtn,
            { backgroundColor: theme.backgroundElement, borderColor: theme.border },
            pressed && styles.pressed,
          ]}
        >
          <ThemedText variant="smallBold" themeColor="textSecondary">
            {summary.linkedCount}/{summary.totalPlatforms} linked
          </ThemedText>
        </Pressable>
      }
    >
      {/* Quiet horizontal status strip */}
      <View
        style={[
          styles.statusStrip,
          { backgroundColor: theme.backgroundElement, borderColor: theme.border },
        ]}
      >
        {summary.platforms.map((row, index) => {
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
            <View
              key={row.platform}
              style={[
                styles.statusCell,
                index > 0 && [styles.statusDivider, { borderLeftColor: theme.border }],
              ]}
            >
              <PlatformBadge platform={row.platform} size="sm" />
              <ThemedText variant="smallBold" style={{ color: toneColor }}>
                {FRESHNESS_LABEL[row.freshness]}
              </ThemedText>
            </View>
          );
        })}
      </View>

      {/* Platforms */}
      <View style={styles.section}>
        <SectionHeader
          title="Platforms"
          subtitle="Ratings and solved counts kept separate per judge"
        />
        <View style={styles.stack}>
          <CodeforcesCard compact />
          <LeetCodeCard compact />
          <CodeChefCard compact />
        </View>
      </View>

      {/* LeetCode difficulty breakdown */}
      {showLeetCodeBreakdown && lcSnapshot ? (
        <View style={styles.section}>
          <SectionHeader
            title="LeetCode breakdown"
            trailing={
              <ThemedText variant="code" themeColor="textMuted">
                {lcSnapshot.solved.total} solved
              </ThemedText>
            }
          />
          <View style={card}>
            <ProgressBar
              value={lcSnapshot.solved.easy}
              max={Math.max(lcSnapshot.solved.total, 1)}
              color={theme.success}
              height={4}
              label="Easy"
              trailingLabel={String(lcSnapshot.solved.easy)}
            />
            <ProgressBar
              value={lcSnapshot.solved.medium}
              max={Math.max(lcSnapshot.solved.total, 1)}
              color={theme.warning}
              height={4}
              label="Medium"
              trailingLabel={String(lcSnapshot.solved.medium)}
            />
            <ProgressBar
              value={lcSnapshot.solved.hard}
              max={Math.max(lcSnapshot.solved.total, 1)}
              color={theme.danger}
              height={4}
              label="Hard"
              trailingLabel={String(lcSnapshot.solved.hard)}
            />
          </View>
        </View>
      ) : null}

      {/* Recent Activity */}
      <View style={styles.section}>
        <SectionHeader
          title="Recent activity"
          subtitle="Accepted submissions across synced feeds"
        />
        {summary.recentActivity.length === 0 ? (
          <View style={card}>
            <ThemedText variant="small" themeColor="textMuted">
              Sync Codeforces or LeetCode to populate recent accepted problems.
            </ThemedText>
          </View>
        ) : (
          <View style={[card, styles.listCard]}>
            {summary.recentActivity.map((item, index) => (
              <Pressable
                key={item.id}
                disabled={!item.url}
                onPress={() => {
                  if (item.url) void Linking.openURL(item.url);
                }}
                accessibilityRole={item.url ? 'link' : 'text'}
                style={({ pressed }) => [
                  styles.listRow,
                  index > 0 && [styles.rowDivider, { borderTopColor: theme.border }],
                  pressed && item.url && styles.pressed,
                ]}
              >
                <View style={styles.rowContent}>
                  <ThemedText variant="heading" numberOfLines={1}>
                    {item.title}
                  </ThemedText>
                  <View style={styles.metaLine}>
                    <PlatformBadge platform={item.platform} size="sm" />
                    <ThemedText variant="code" themeColor="textMuted">
                      {formatShortTime(item.submittedAt)}
                    </ThemedText>
                  </View>
                </View>
                {item.url ? (
                  <ExternalLink size={14} color={theme.textMuted} strokeWidth={1.75} />
                ) : null}
              </Pressable>
            ))}
          </View>
        )}
      </View>

      {/* Data Freshness */}
      <View style={styles.section}>
        <SectionHeader title="Freshness" />
        <View style={[card, styles.listCard]}>
          {summary.platforms.map((row, index) => (
            <View
              key={row.platform}
              style={[
                styles.freshnessRow,
                index > 0 && [styles.rowDivider, { borderTopColor: theme.border }],
              ]}
            >
              <PlatformBadge platform={row.platform} size="sm" />
              <ThemedText variant="code" themeColor="textMuted">
                {FRESHNESS_LABEL[row.freshness]} ·{' '}
                {row.lastUpdatedAt ? formatShortTime(row.lastUpdatedAt) : '—'}
              </ThemedText>
            </View>
          ))}
        </View>
      </View>

      {missionQuery.data ? <SampleMissionSection summary={missionQuery.data} /> : null}

      <View style={styles.section}>
        <SectionHeader title="Contests" />
        <Pressable
          onPress={() => router.push('/contests')}
          accessibilityRole="button"
          style={({ pressed }) => [card, styles.contestRow, pressed && styles.pressed]}
        >
          <Trophy size={16} color={theme.textSecondary} strokeWidth={1.75} />
          <ThemedText variant="small" themeColor="textSecondary" style={styles.flex1}>
            Open the live contest calendar and local reminders
          </ThemedText>
          <ExternalLink size={14} color={theme.textMuted} strokeWidth={1.75} />
        </Pressable>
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
        title="Daily checklist (sample)"
        trailing={
          <ThemedText variant="code" themeColor="textMuted">
            {doneCount}/{summary.mission.length}
          </ThemedText>
        }
      />
      <View
        style={[
          styles.card,
          styles.listCard,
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
                index > 0 && [styles.rowDivider, { borderTopColor: theme.border }],
                pressed && styles.pressed,
              ]}
            >
              {done ? (
                <CircleCheck size={17} color={theme.success} strokeWidth={1.75} />
              ) : (
                <Circle size={17} color={theme.textMuted} strokeWidth={1.5} />
              )}
              <View style={styles.rowContent}>
                <ThemedText
                  variant="default"
                  style={done && { textDecorationLine: 'line-through', color: theme.textMuted }}
                >
                  {task.title}
                </ThemedText>
                <ThemedText variant="small" themeColor="textMuted">
                  {task.detail} · {task.minutes}m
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
    gap: 10,
  },
  stack: {
    gap: 10,
  },
  manageBtn: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.xs,
    paddingVertical: 5,
    paddingHorizontal: 10,
  },
  statusStrip: {
    flexDirection: 'row',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.lg,
    overflow: 'hidden',
  },
  statusCell: {
    flex: 1,
    paddingVertical: 11,
    paddingHorizontal: 10,
    gap: 3,
    alignItems: 'flex-start',
  },
  statusDivider: {
    borderLeftWidth: StyleSheet.hairlineWidth,
  },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.lg,
    padding: 14,
    gap: 12,
  },
  listCard: {
    paddingVertical: 4,
    paddingHorizontal: 14,
    gap: 0,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 11,
  },
  rowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  rowContent: {
    flex: 1,
    gap: 3,
  },
  metaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  freshnessRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
  },
  taskRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 11,
  },
  contestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
  },
  flex1: {
    flex: 1,
  },
  pressed: {
    opacity: 0.72,
  },
});
