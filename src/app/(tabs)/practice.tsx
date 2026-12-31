import { useQuery } from '@tanstack/react-query';
import { Check, ExternalLink, Filter, RefreshCw, Sparkles, X } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { DifficultyPill } from '@/components/difficulty-pill';
import { CircleButton } from '@/components/circle-button';
import { ListRow } from '@/components/list-row';
import { PlatformBadge } from '@/components/platform-badge';
import { ProgressBar } from '@/components/progress-bar';
import { ScreenContainer } from '@/components/screen-container';
import { SectionHeader } from '@/components/section-header';
import { SegmentedControl, type SegmentedOption } from '@/components/segmented-control';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Card, Divider } from '@/components/surface';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, withAlpha } from '@/constants/theme';
import { PROBLEMS_FIXTURE, TOPICS_FIXTURE } from '@/fixtures/problems';
import { REVISION_TASKS_FIXTURE } from '@/fixtures/upsolve';
import { useTheme } from '@/hooks/use-theme';
import type { LeetCodeSnapshot } from '@/platforms/leetcode/types';
import { buildLeetCodeProblemUrl } from '@/platforms/summary';
import {
  buildDailyRecommendations,
  type PracticeRecommendation,
  type RecommendationCategory,
} from '@/recommendations/engine';
import { useContestsStore } from '@/store/contests';
import { useLeetCodeStore } from '@/store/leetcode';
import { useSettingsStore } from '@/store/settings';
import type { Difficulty, Problem, RevisionTask } from '@/types';

const DIFFICULTIES: readonly SegmentedOption<Difficulty | 'all'>[] = [
  { value: 'all', label: 'All' },
  { value: 'easy', label: 'Easy' },
  { value: 'medium', label: 'Medium' },
  { value: 'hard', label: 'Hard' },
];

const CATEGORY_LABEL: Record<RecommendationCategory, string> = {
  revision: 'Revision',
  difficulty_progression: 'Progression',
  consistency: 'Consistency',
  contest_prep: 'Contest prep',
};

export default function PracticeScreen() {
  const theme = useTheme();
  const [difficulty, setDifficulty] = useState<Difficulty | 'all'>('all');
  const [topic, setTopic] = useState<string | null>(null);
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [evaluatedAtMs, setEvaluatedAtMs] = useState(() => Date.now());

  const dailyGoal = useSettingsStore((state) => state.settings.dailyGoal);
  const lcSnapshot = useLeetCodeStore((state) => state.snapshot);
  const lcContestSlice = useContestsStore((state) => state.platforms.leetcode);

  const upcomingContests = useMemo(
    () => lcContestSlice.snapshot?.contests ?? [],
    [lcContestSlice.snapshot],
  );

  const daily = useMemo(
    () =>
      buildDailyRecommendations({
        leetcode: lcSnapshot,
        upcomingContests,
        dailyGoal,
        dismissedIds,
        nowMs: evaluatedAtMs,
      }),
    [lcSnapshot, upcomingContests, dailyGoal, dismissedIds, evaluatedAtMs],
  );

  const query = useQuery({
    queryKey: ['problems'],
    queryFn: async (): Promise<Problem[]> => PROBLEMS_FIXTURE,
  });

  const problems = query.data;
  const filtered = useMemo(
    () =>
      (problems ?? []).filter(
        (problem) =>
          (difficulty === 'all' || problem.difficulty === difficulty) &&
          (topic === null || problem.topics.includes(topic)),
      ),
    [problems, difficulty, topic],
  );

  const solvedToday = daily.solvedTodayCount;

  const clearFilters = () => {
    setDifficulty('all');
    setTopic(null);
  };

  const handleRefreshRecommendations = () => {
    setDismissedIds([]);
    setEvaluatedAtMs(Date.now());
  };

  const dismissRecommendation = (id: string) => {
    setDismissedIds((prev) => [...prev, id]);
  };

  return (
    <ScreenContainer
      title="Practice"
      tabBarSpace
      trailing={
        <CircleButton
          size={40}
          onPress={handleRefreshRecommendations}
          accessibilityLabel="Refresh recommendations"
        >
          <RefreshCw size={17} color={theme.strong} strokeWidth={1.75} />
        </CircleButton>
      }
    >
      {/* Open daily goal progress */}
      <View style={styles.goalBlock}>
        <View style={styles.goalTop}>
          <ThemedText variant="subtitle">
            {solvedToday !== null
              ? `${solvedToday} of ${daily.dailyGoal} today`
              : `Goal · ${daily.dailyGoal}/day`}
          </ThemedText>
          <ThemedText variant="small" themeColor="textMuted">
            {solvedToday !== null ? 'LeetCode feed' : 'Sync to track'}
          </ThemedText>
        </View>
        <ProgressBar value={solvedToday ?? 0} max={daily.dailyGoal} height={4} />
      </View>

      {/* Recommended practice — quiet hairline list, no black slab */}
      <View style={styles.section}>
        <SectionHeader title="Recommended" subtitle={daily.dataNote} />
        {daily.recommendations.length > 0 ? (
          <Card padded={false}>
            {daily.recommendations.map((rec, index) => (
              <RecommendationRow
                key={rec.id}
                recommendation={rec}
                divider={index > 0}
                onDismiss={() => dismissRecommendation(rec.id)}
              />
            ))}
          </Card>
        ) : (
          <EmptyState
            icon={Sparkles}
            title={daily.hasEnoughData ? 'All caught up' : 'Not enough data yet'}
            description={
              daily.hasEnoughData
                ? 'You dismissed all current suggestions. Refresh to restore them.'
                : 'Link and sync LeetCode to generate grounded recommendations.'
            }
            actionLabel={daily.hasEnoughData ? 'Restore' : undefined}
            onAction={daily.hasEnoughData ? handleRefreshRecommendations : undefined}
          />
        )}
      </View>

      {/* Restored LeetCode-only upsolve & spaced review section */}
      <UpsolveRevisionSection lcSnapshot={lcSnapshot} />

      {/* Sample LeetCode problem catalog */}
      <View style={styles.section}>
        <SectionHeader title="Problem catalog · sample" subtitle="Browse by difficulty and topic" />
        <SegmentedControl
          options={DIFFICULTIES}
          value={difficulty}
          onChange={setDifficulty}
          accessibilityLabel="Filter problems by difficulty"
        />
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.topicScroll}
          contentContainerStyle={styles.topicRow}
        >
          <TopicTab label="All topics" selected={topic === null} onPress={() => setTopic(null)} />
          {TOPICS_FIXTURE.map((option) => (
            <TopicTab
              key={option}
              label={option}
              selected={topic === option}
              onPress={() => setTopic(option)}
            />
          ))}
        </ScrollView>
      </View>

      {query.isPending ? (
        <LoadingState label="Loading problems…" />
      ) : query.isError ? (
        <ErrorState
          message="The problem list could not be loaded."
          onRetry={() => query.refetch()}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Filter}
          title="No problems match"
          description="Try a different difficulty or clear the topic filter."
          actionLabel="Clear filters"
          onAction={clearFilters}
        />
      ) : (
        <Card padded={false}>
          {filtered.map((problem, index) => (
            <ListRow
              key={problem.id}
              divider={index > 0}
              title={<ThemedText variant="heading">{problem.title}</ThemedText>}
              subtitle={
                <ThemedText variant="small" themeColor="textMuted">
                  {problem.topics.join(' · ')}
                </ThemedText>
              }
              meta={
                <>
                  <DifficultyPill difficulty={problem.difficulty} size="sm" />
                  <ThemedText variant="small" themeColor="textMuted">
                    {problem.acceptance}% · ~{problem.estimatedMinutes}m
                  </ThemedText>
                </>
              }
            />
          ))}
        </Card>
      )}
    </ScreenContainer>
  );
}

function TopicTab({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.topicTab,
        selected && { borderBottomColor: theme.text, borderBottomWidth: 1.5 },
        pressed && styles.pressed,
      ]}
    >
      <ThemedText
        variant="smallBold"
        style={{ color: selected ? theme.text : theme.textMuted }}
        numberOfLines={1}
      >
        {label}
      </ThemedText>
    </Pressable>
  );
}

function RecommendationRow({
  recommendation,
  divider,
  onDismiss,
}: {
  recommendation: PracticeRecommendation;
  divider: boolean;
  onDismiss: () => void;
}) {
  const theme = useTheme();
  const isEvidence = recommendation.confidence === 'evidence';
  const url = recommendation.problemUrl;

  return (
    <ListRow
      divider={divider}
      onPress={url ? () => void Linking.openURL(url) : undefined}
      accessibilityRole={url ? 'link' : 'text'}
      title={
        <View style={styles.titleRow}>
          <ThemedText variant="heading" style={styles.flex1}>
            {recommendation.title}
          </ThemedText>
          {url ? <ExternalLink size={13} color={theme.textMuted} strokeWidth={1.75} /> : null}
        </View>
      }
      subtitle={
        <ThemedText variant="small" themeColor="textSecondary">
          {recommendation.explanation}
        </ThemedText>
      }
      meta={
        <>
          <ThemedText variant="small" themeColor="textMuted">
            {CATEGORY_LABEL[recommendation.category]}
          </ThemedText>
          <ThemedText
            variant="small"
            style={{ color: isEvidence ? theme.success : theme.textMuted }}
          >
            {isEvidence ? 'From feed' : 'Guidance'}
          </ThemedText>
          {recommendation.difficultyLabel ? (
            <ThemedText variant="small" themeColor="textMuted">
              {recommendation.difficultyLabel}
            </ThemedText>
          ) : null}
        </>
      }
      trailing={
        <Pressable
          onPress={onDismiss}
          hitSlop={8}
          accessibilityLabel={`Dismiss ${recommendation.title}`}
          accessibilityRole="button"
          style={({ pressed }) => [styles.dismissBtn, pressed && styles.pressed]}
        >
          <X size={14} color={theme.textMuted} strokeWidth={1.75} />
        </Pressable>
      }
    />
  );
}

function UpsolveRevisionSection({ lcSnapshot }: { lcSnapshot: LeetCodeSnapshot | null }) {
  const theme = useTheme();
  const [completed, setCompleted] = useState<Record<string, boolean>>({});
  const tasks = REVISION_TASKS_FIXTURE;
  const doneCount = tasks.filter((task) => completed[task.id]).length;

  const toggle = (task: RevisionTask) => {
    setCompleted((current) => ({ ...current, [task.id]: !current[task.id] }));
  };

  const recentAccepted = (lcSnapshot?.recentAccepted ?? []).slice(0, 3);

  return (
    <View style={styles.section}>
      <SectionHeader
        title="Upsolve & revision"
        subtitle="Failed attempts are unavailable from LeetCode’s public endpoint"
        trailing={
          <ThemedText variant="code" themeColor="textMuted">
            {doneCount}/{tasks.length}
          </ThemedText>
        }
      />

      {recentAccepted.length > 0 ? (
        <Card padded={false}>
          {recentAccepted.map((sub, index) => {
            const url = buildLeetCodeProblemUrl(sub.titleSlug);
            return (
              <ListRow
                key={sub.id}
                divider={index > 0}
                onPress={url ? () => void Linking.openURL(url) : undefined}
                accessibilityRole={url ? 'link' : 'text'}
                title={
                  <ThemedText variant="heading" numberOfLines={1}>
                    {sub.title}
                  </ThemedText>
                }
                subtitle={
                  <ThemedText variant="small" themeColor="textMuted">
                    Re-solve from memory · live feed
                  </ThemedText>
                }
                trailing={
                  url ? (
                    <ExternalLink size={14} color={theme.textMuted} strokeWidth={1.75} />
                  ) : undefined
                }
              />
            );
          })}
        </Card>
      ) : null}

      <View>
        {tasks.map((task, index) => {
          const done = Boolean(completed[task.id]);
          return (
            <View key={task.id}>
              {index > 0 ? <Divider inset={34} /> : null}
              <Pressable
                onPress={() => toggle(task)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: done }}
                style={({ pressed }) => [styles.checkRow, pressed && styles.pressed]}
              >
                <View
                  style={[
                    styles.checkCircle,
                    {
                      borderColor: done ? theme.success : theme.borderStrong,
                      backgroundColor: done ? withAlpha(theme.success, 0.14) : 'transparent',
                    },
                  ]}
                >
                  {done ? <Check size={12} color={theme.success} strokeWidth={2.5} /> : null}
                </View>
                <View style={styles.checkText}>
                  <ThemedText
                    variant="default"
                    style={
                      done
                        ? { textDecorationLine: 'line-through', color: theme.textMuted }
                        : undefined
                    }
                    numberOfLines={1}
                  >
                    {task.problemTitle}
                  </ThemedText>
                  <View style={styles.inlineMeta}>
                    <PlatformBadge platform="leetcode" size="sm" />
                    <DifficultyPill difficulty={task.difficulty} size="sm" />
                    <ThemedText variant="small" themeColor="textMuted">
                      Sample · {dueLabel(task)}
                    </ThemedText>
                  </View>
                </View>
              </Pressable>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function dueLabel(task: RevisionTask): string {
  if (task.dueInDays === 0) return 'Today';
  if (task.dueInDays === 1) return 'Tomorrow';
  return `In ${task.dueInDays}d`;
}

const styles = StyleSheet.create({
  goalBlock: {
    gap: Spacing.two,
  },
  goalTop: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  section: {
    gap: Spacing.stack,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  flex1: {
    flex: 1,
  },
  dismissBtn: {
    padding: 4,
  },
  topicScroll: {
    marginHorizontal: -Spacing.gutter,
  },
  topicRow: {
    flexDirection: 'row',
    gap: Spacing.three,
    paddingHorizontal: Spacing.gutter,
  },
  topicTab: {
    paddingBottom: 6,
    borderBottomWidth: 1.5,
    borderBottomColor: 'transparent',
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
  },
  checkCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.25,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkText: {
    flex: 1,
    gap: 3,
  },
  inlineMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  pressed: {
    opacity: 0.6,
  },
});
