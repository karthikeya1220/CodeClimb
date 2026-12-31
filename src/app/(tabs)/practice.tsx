import { useQuery } from '@tanstack/react-query';
import {
  Circle,
  CircleCheck,
  ExternalLink,
  Filter,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { DifficultyPill } from '@/components/difficulty-pill';
import { FilterChip } from '@/components/filter-chip';
import { ListRow } from '@/components/list-row';
import { PlatformBadge } from '@/components/platform-badge';
import { ProgressBar } from '@/components/progress-bar';
import { ProgressRing } from '@/components/progress-ring';
import { ScreenContainer } from '@/components/screen-container';
import { SectionHeader } from '@/components/section-header';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Card } from '@/components/surface';
import { ThemedText } from '@/components/themed-text';
import { Colors, Radius, Spacing } from '@/constants/theme';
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

const DIFFICULTIES: readonly { key: Difficulty | 'all'; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'easy', label: 'Easy' },
  { key: 'medium', label: 'Medium' },
  { key: 'hard', label: 'Hard' },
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

  const primaryRecommendation = daily.recommendations[0] ?? null;
  const otherRecommendations = daily.recommendations.slice(1);

  const solvedToday = daily.solvedTodayCount;
  const goalProgress = solvedToday !== null ? solvedToday / Math.max(daily.dailyGoal, 1) : 0;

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
      subtitle="Daily recommendations & LeetCode catalog"
      tabBarSpace
      trailing={
        <Pressable
          onPress={handleRefreshRecommendations}
          accessibilityLabel="Refresh recommendations"
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.refreshBtn,
            { backgroundColor: theme.backgroundElement, borderColor: theme.border },
            pressed && styles.pressed,
          ]}
        >
          <RefreshCw size={14} color={theme.text} strokeWidth={2.25} />
          <ThemedText variant="smallBold">Refresh</ThemedText>
        </Pressable>
      }
    >
      {/* Daily practice goal */}
      <Card elevation>
        <View style={styles.goalRow}>
          <ProgressRing progress={goalProgress} size={84} strokeWidth={7}>
            <ThemedText variant="display">{solvedToday ?? '—'}</ThemedText>
            <ThemedText variant="small" themeColor="textMuted">
              of {daily.dailyGoal}
            </ThemedText>
          </ProgressRing>

          <View style={styles.goalText}>
            <ThemedText variant="eyebrow" themeColor="textMuted" style={styles.uppercase}>
              Daily practice goal
            </ThemedText>
            <ThemedText variant="subtitle">
              {solvedToday !== null
                ? `${solvedToday} / ${daily.dailyGoal} today`
                : `Goal: ${daily.dailyGoal}/day`}
            </ThemedText>
            <ProgressBar
              value={solvedToday ?? 0}
              max={daily.dailyGoal}
              label={
                solvedToday !== null
                  ? 'Unique accepted today in your LeetCode feed'
                  : 'Sync LeetCode to track daily progress'
              }
            />
            {solvedToday === null ? (
              <ThemedText variant="small" themeColor="textSecondary">
                Syncing is required — this count appears once your LeetCode account is linked and
                fetched.
              </ThemedText>
            ) : null}
          </View>
        </View>
      </Card>

      {/* Today's recommended practice */}
      <View style={styles.section}>
        <SectionHeader title="Today’s recommendations" subtitle={daily.dataNote} />
        {primaryRecommendation ? (
          <>
            <PrimaryRecommendation
              recommendation={primaryRecommendation}
              onDismiss={() => dismissRecommendation(primaryRecommendation.id)}
            />
            {otherRecommendations.length > 0 ? (
              <Card padded={false}>
                {otherRecommendations.map((rec, index) => (
                  <RecommendationRow
                    key={rec.id}
                    recommendation={rec}
                    divider={index > 0}
                    onDismiss={() => dismissRecommendation(rec.id)}
                  />
                ))}
              </Card>
            ) : null}
          </>
        ) : (
          <EmptyState
            icon={Sparkles}
            title={daily.hasEnoughData ? 'All caught up' : 'Not enough data yet'}
            description={
              daily.hasEnoughData
                ? 'You dismissed all current suggestions. Tap Refresh to restore them.'
                : 'Link and sync LeetCode from your Profile to generate grounded recommendations.'
            }
            actionLabel={daily.hasEnoughData ? 'Restore' : undefined}
            onAction={daily.hasEnoughData ? handleRefreshRecommendations : undefined}
          />
        )}
      </View>

      {/* Restored LeetCode-only upsolve & spaced review section */}
      <UpsolveRevisionSection lcSnapshot={lcSnapshot} />

      {/* Sample LeetCode problem catalog (fixture, clearly labeled) */}
      <View style={styles.section}>
        <SectionHeader
          title="Sample problem catalog"
          subtitle="Fixture list for browsing by difficulty and topic"
        />
        <View style={styles.chipRow}>
          {DIFFICULTIES.map((option) => (
            <FilterChip
              key={option.key}
              label={option.label}
              selected={difficulty === option.key}
              onPress={() => setDifficulty(option.key)}
            />
          ))}
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.topicScroll}
          contentContainerStyle={styles.topicRow}
        >
          <FilterChip label="All topics" selected={topic === null} onPress={() => setTopic(null)} />
          {TOPICS_FIXTURE.map((option) => (
            <FilterChip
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
        <View style={styles.section}>
          <SectionHeader
            title="Sample problems"
            subtitle={`${filtered.length} of ${problems?.length ?? 0} sample items`}
          />
          <Card padded={false}>
            {filtered.map((problem, index) => (
              <ProblemRow key={problem.id} problem={problem} divider={index > 0} />
            ))}
          </Card>
        </View>
      )}
    </ScreenContainer>
  );
}

/** The single inverted emphasis surface: today's top recommendation. */
function PrimaryRecommendation({
  recommendation,
  onDismiss,
}: {
  recommendation: PracticeRecommendation;
  onDismiss: () => void;
}) {
  const theme = useTheme();
  const isEvidence = recommendation.confidence === 'evidence';
  const url = recommendation.problemUrl;
  const confidenceColor = isEvidence ? Colors.dark.success : theme.inverseMuted;

  return (
    <Card tone="inverted" style={styles.recCard}>
      <View style={styles.recHeader}>
        <ThemedText variant="eyebrow" themeColor="inverseMuted" style={styles.uppercase}>
          {CATEGORY_LABEL[recommendation.category]}
        </ThemedText>
        <View style={styles.recHeaderEnd}>
          <ThemedText variant="smallBold" style={{ color: confidenceColor }}>
            {isEvidence ? 'Evidence' : 'Guidance'}
          </ThemedText>
          <Pressable
            onPress={onDismiss}
            accessibilityLabel={`Dismiss ${recommendation.title}`}
            accessibilityRole="button"
            style={({ pressed }) => [styles.dismissBtn, pressed && styles.pressed]}
          >
            <X size={15} color={theme.inverseMuted} strokeWidth={2.25} />
          </Pressable>
        </View>
      </View>

      <Pressable
        disabled={!url}
        onPress={url ? () => void Linking.openURL(url) : undefined}
        accessibilityRole={url ? 'link' : 'text'}
        style={({ pressed }) => [styles.recBody, pressed && url && styles.pressed]}
      >
        <View style={styles.titleRow}>
          <ThemedText variant="subtitle" themeColor="inverse" style={styles.flex1}>
            {recommendation.title}
          </ThemedText>
          {url ? <ExternalLink size={15} color={theme.inverseMuted} strokeWidth={2.25} /> : null}
        </View>
        <ThemedText variant="small" themeColor="inverseSecondary">
          {recommendation.explanation}
        </ThemedText>
        <View style={styles.rowMeta}>
          {recommendation.difficultyLabel ? (
            <ThemedText variant="smallBold" themeColor="inverseSecondary">
              {recommendation.difficultyLabel}
            </ThemedText>
          ) : null}
        </View>
      </Pressable>
    </Card>
  );
}

/** Quieter recommendations read as one continuous list. */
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
      title={<ThemedText variant="heading">{recommendation.title}</ThemedText>}
      subtitle={
        <ThemedText variant="small" themeColor="textSecondary">
          {recommendation.explanation}
        </ThemedText>
      }
      meta={
        <>
          <ThemedText variant="eyebrow" themeColor="textMuted" style={styles.uppercase}>
            {CATEGORY_LABEL[recommendation.category]}
          </ThemedText>
          <ThemedText
            variant="smallBold"
            style={{ color: isEvidence ? theme.success : theme.textMuted }}
          >
            {isEvidence ? 'Evidence' : 'Guidance'}
          </ThemedText>
          {recommendation.difficultyLabel ? (
            <ThemedText variant="smallBold" themeColor="textMuted">
              {recommendation.difficultyLabel}
            </ThemedText>
          ) : null}
        </>
      }
      trailing={
        <Pressable
          onPress={onDismiss}
          accessibilityLabel={`Dismiss ${recommendation.title}`}
          accessibilityRole="button"
          style={({ pressed }) => [styles.dismissBtn, pressed && styles.pressed]}
        >
          <X size={15} color={theme.textMuted} strokeWidth={2.25} />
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
  const dueToday = tasks.filter((task) => task.dueInDays === 0);
  const later = tasks.filter((task) => task.dueInDays > 0);

  return (
    <View style={styles.section}>
      <SectionHeader
        title="Upsolve & revision"
        subtitle="Re-solve from memory · LeetCode public data does not expose failed attempts"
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
                  <ThemedText variant="small" themeColor="textSecondary">
                    Accepted submission from your synced feed · re-solve cleanly from memory
                  </ThemedText>
                }
                meta={
                  <>
                    <PlatformBadge platform="leetcode" size="sm" />
                    <ThemedText variant="small" themeColor="textMuted">
                      Live feed
                    </ThemedText>
                  </>
                }
                trailing={
                  url ? (
                    <ExternalLink size={15} color={theme.textMuted} strokeWidth={1.75} />
                  ) : undefined
                }
              />
            );
          })}
        </Card>
      ) : null}

      <Card style={styles.revisionProgress}>
        <ProgressBar
          value={doneCount}
          max={tasks.length}
          label="Sample review queue (preview)"
          trailingLabel={`${doneCount} / ${tasks.length}`}
        />
        <ThemedText variant="small" themeColor="textMuted">
          Sample LeetCode items only — not your submission history. Failed attempts and wrong
          answers are unavailable from LeetCode’s public endpoint.
        </ThemedText>
      </Card>

      <Card padded={false}>
        {[...dueToday, ...later].map((task, index) => {
          const done = Boolean(completed[task.id]);
          return (
            <ListRow
              key={task.id}
              divider={index > 0}
              onPress={() => toggle(task)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: done }}
              leading={
                done ? (
                  <CircleCheck size={20} color={theme.success} strokeWidth={2} />
                ) : (
                  <Circle size={20} color={theme.textMuted} strokeWidth={1.75} />
                )
              }
              title={
                <ThemedText
                  variant="heading"
                  style={
                    done
                      ? { textDecorationLine: 'line-through', color: theme.textMuted }
                      : undefined
                  }
                >
                  {task.problemTitle}
                </ThemedText>
              }
              subtitle={
                <ThemedText variant="small" themeColor="textSecondary">
                  {task.reason}
                </ThemedText>
              }
              meta={
                <>
                  <PlatformBadge platform="leetcode" size="sm" />
                  <DifficultyPill difficulty={task.difficulty} size="sm" />
                  <ThemedText variant="small" themeColor="textMuted">
                    review #{task.reviewRound}
                  </ThemedText>
                </>
              }
              trailing={
                <ThemedText
                  variant="smallBold"
                  numberOfLines={1}
                  themeColor={task.dueInDays === 0 ? 'text' : 'textMuted'}
                >
                  {dueLabel(task)}
                </ThemedText>
              }
            />
          );
        })}
      </Card>
    </View>
  );
}

function dueLabel(task: RevisionTask): string {
  if (task.dueInDays === 0) return 'Due today';
  if (task.dueInDays === 1) return 'Due tomorrow';
  return `Due in ${task.dueInDays}d`;
}

function ProblemRow({ problem, divider }: { problem: Problem; divider: boolean }) {
  return (
    <ListRow
      divider={divider}
      title={<ThemedText variant="heading">{problem.title}</ThemedText>}
      subtitle={
        <ThemedText variant="small" themeColor="textSecondary">
          {problem.topics.join(' · ')}
        </ThemedText>
      }
      meta={
        <>
          <PlatformBadge platform="leetcode" size="sm" />
          <DifficultyPill difficulty={problem.difficulty} size="sm" />
          <ThemedText variant="small" themeColor="textMuted">
            {problem.acceptance}% acceptance · ~{problem.estimatedMinutes} min
          </ThemedText>
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  uppercase: {
    textTransform: 'uppercase',
  },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.pill,
    paddingVertical: 7,
    paddingHorizontal: 12,
    marginTop: 2,
  },
  pressed: {
    opacity: 0.62,
  },
  section: {
    gap: Spacing.stack,
  },
  revisionProgress: {
    gap: Spacing.two,
  },
  goalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.four,
  },
  goalText: {
    flex: 1,
    gap: Spacing.two,
    minWidth: 0,
  },
  recCard: {
    gap: Spacing.two,
  },
  recHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  recHeaderEnd: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  recBody: {
    gap: Spacing.one,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  flex1: {
    flex: 1,
  },
  rowMeta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.two,
    marginTop: Spacing.one,
  },
  dismissBtn: {
    padding: 4,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  topicScroll: {
    marginHorizontal: -Spacing.gutter,
  },
  topicRow: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: Spacing.gutter,
  },
});
