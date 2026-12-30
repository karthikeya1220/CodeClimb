import { useQuery } from '@tanstack/react-query';
import { ExternalLink, Filter, RefreshCw, Sparkles, X } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { DifficultyPill } from '@/components/difficulty-pill';
import { PlatformBadge } from '@/components/platform-badge';
import { ProgressBar } from '@/components/progress-bar';
import { ScreenContainer } from '@/components/screen-container';
import { SectionHeader } from '@/components/section-header';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, withAlpha } from '@/constants/theme';
import { PROBLEMS_FIXTURE, TOPICS_FIXTURE } from '@/fixtures/problems';
import { useTheme } from '@/hooks/use-theme';
import type { ContestItem } from '@/platforms/contests/types';
import {
  buildDailyRecommendations,
  type PracticeRecommendation,
  type RecommendationCategory,
} from '@/recommendations/engine';
import { useCodeChefStore } from '@/store/codechef';
import { useCodeforcesStore } from '@/store/codeforces';
import { useContestsStore } from '@/store/contests';
import { useLeetCodeStore } from '@/store/leetcode';
import { useSettingsStore } from '@/store/settings';
import type { Difficulty, Problem } from '@/types';

const DIFFICULTIES: readonly { key: Difficulty | 'all'; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'easy', label: 'Easy' },
  { key: 'medium', label: 'Medium' },
  { key: 'hard', label: 'Hard' },
];

const CATEGORY_LABEL: Record<RecommendationCategory, string> = {
  weak_area: 'Weak area',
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
  const cfSnapshot = useCodeforcesStore((state) => state.snapshot);
  const lcSnapshot = useLeetCodeStore((state) => state.snapshot);
  const ccSnapshot = useCodeChefStore((state) => state.snapshot);
  const contestPlatforms = useContestsStore((state) => state.platforms);

  const upcomingContests = useMemo<ContestItem[]>(() => {
    const items: ContestItem[] = [];
    for (const platform of ['codeforces', 'leetcode', 'codechef'] as const) {
      const snap = contestPlatforms[platform].snapshot;
      if (snap) items.push(...snap.contests);
    }
    return items;
  }, [contestPlatforms]);

  const daily = useMemo(
    () =>
      buildDailyRecommendations({
        codeforces: cfSnapshot,
        leetcode: lcSnapshot,
        codechef: ccSnapshot,
        upcomingContests,
        dailyGoal,
        dismissedIds,
        nowMs: evaluatedAtMs,
      }),
    [cfSnapshot, lcSnapshot, ccSnapshot, upcomingContests, dailyGoal, dismissedIds, evaluatedAtMs],
  );

  const cfRecentSolved = useMemo(
    () => (cfSnapshot?.solvedProblems ?? []).slice(0, 5),
    [cfSnapshot],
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

  const clearFilters = () => {
    setDifficulty('all');
    setTopic(null);
  };

  const handleRefreshRecommendations = () => {
    setDismissedIds([]);
    setEvaluatedAtMs(Date.now());
  };

  const card = { backgroundColor: theme.backgroundElement, borderColor: theme.border };

  return (
    <ScreenContainer
      title="Practice"
      subtitle="Deterministic recommendations & practice catalog"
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
      {/* Daily Practice Goal */}
      <View style={[styles.goalCard, card]}>
        <View style={styles.goalHeader}>
          <ThemedText variant="heading">Daily practice goal</ThemedText>
          <ThemedText variant="smallBold" themeColor="accent">
            {daily.solvedTodayCount !== null
              ? `${daily.solvedTodayCount} / ${daily.dailyGoal} today`
              : `Goal: ${daily.dailyGoal}/day`}
          </ThemedText>
        </View>
        <ProgressBar
          value={daily.solvedTodayCount ?? 0}
          max={daily.dailyGoal}
          label={
            daily.solvedTodayCount !== null
              ? 'Accepted today in synced Codeforces & LeetCode feeds'
              : 'Sync Codeforces or LeetCode to track daily progress'
          }
        />
      </View>

      {/* Today's Recommended Practice */}
      <View style={styles.section}>
        <SectionHeader title="Today’s recommendations" subtitle={daily.dataNote} />
        {daily.recommendations.length === 0 ? (
          <EmptyState
            icon={Sparkles}
            title={daily.hasEnoughData ? 'All caught up' : 'Not enough data yet'}
            description={
              daily.hasEnoughData
                ? 'You dismissed all current suggestions. Tap Refresh to restore them.'
                : 'Link and sync Codeforces or LeetCode from your Profile to generate grounded recommendations.'
            }
            actionLabel={daily.hasEnoughData ? 'Restore' : undefined}
            onAction={daily.hasEnoughData ? handleRefreshRecommendations : undefined}
          />
        ) : (
          <View style={styles.list}>
            {daily.recommendations.map((rec) => (
              <RecommendationCard
                key={rec.id}
                recommendation={rec}
                onDismiss={() => setDismissedIds((prev) => [...prev, rec.id])}
              />
            ))}
          </View>
        )}
      </View>

      {/* Live Codeforces recently solved */}
      {cfSnapshot && cfRecentSolved.length > 0 ? (
        <View style={styles.section}>
          <SectionHeader
            title="Recently solved on Codeforces"
            subtitle={
              cfSnapshot.stats.submissionsTruncated
                ? `${cfSnapshot.stats.uniqueSolvedCount} unique solved in latest ${cfSnapshot.stats.totalSubmissions} submissions`
                : `${cfSnapshot.stats.uniqueSolvedCount} unique solved problems`
            }
          />
          <View style={styles.list}>
            {cfRecentSolved.map((sub) => (
              <View key={sub.problemId} style={[styles.row, card]}>
                <View style={styles.rowBody}>
                  <ThemedText variant="heading">
                    {sub.contestId
                      ? `${sub.contestId}${sub.problemIndex}. `
                      : `${sub.problemIndex}. `}
                    {sub.problemName}
                  </ThemedText>
                  <ThemedText variant="small" themeColor="textSecondary">
                    {sub.tags.length > 0 ? sub.tags.slice(0, 4).join(' · ') : 'No tags'}
                  </ThemedText>
                  <View style={styles.rowMeta}>
                    <PlatformBadge platform="codeforces" size="sm" />
                    <ThemedText variant="small" themeColor="textMuted">
                      {sub.problemRating !== null ? `★ ${sub.problemRating} · ` : ''}
                      {sub.programmingLanguage}
                    </ThemedText>
                  </View>
                </View>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {/* Sample Problem Catalog (Task 001, clearly labeled) */}
      <View style={styles.filterGroup}>
        <SectionHeader
          title="Sample problem catalog"
          subtitle="Task 001 fixture list for browsing by difficulty and topic"
        />
        <ThemedText variant="label" themeColor="textMuted">
          Difficulty
        </ThemedText>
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
      </View>

      <View style={styles.filterGroup}>
        <ThemedText variant="label" themeColor="textMuted">
          Topics
        </ThemedText>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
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
          <View style={styles.list}>
            {filtered.map((problem) => (
              <ProblemRow key={problem.id} problem={problem} />
            ))}
          </View>
        </View>
      )}
    </ScreenContainer>
  );
}

function RecommendationCard({
  recommendation,
  onDismiss,
}: {
  recommendation: PracticeRecommendation;
  onDismiss: () => void;
}) {
  const theme = useTheme();
  const isEvidence = recommendation.confidence === 'evidence';

  return (
    <View
      style={[styles.row, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}
    >
      <View style={styles.recHeader}>
        <View style={styles.recBadges}>
          <View
            style={[
              styles.pill,
              { backgroundColor: withAlpha(theme.accent, 0.14), borderColor: theme.accent },
            ]}
          >
            <ThemedText variant="smallBold" style={{ color: theme.accent }}>
              {CATEGORY_LABEL[recommendation.category]}
            </ThemedText>
          </View>
          <View
            style={[
              styles.pill,
              {
                backgroundColor: isEvidence
                  ? withAlpha(theme.success, 0.14)
                  : withAlpha(theme.textMuted, 0.12),
                borderColor: isEvidence ? theme.success : theme.border,
              },
            ]}
          >
            <ThemedText
              variant="smallBold"
              style={{ color: isEvidence ? theme.success : theme.textMuted }}
            >
              {isEvidence ? 'Evidence' : 'Guidance'}
            </ThemedText>
          </View>
        </View>
        <Pressable
          onPress={onDismiss}
          accessibilityLabel={`Dismiss ${recommendation.title}`}
          accessibilityRole="button"
          style={({ pressed }) => [styles.dismissBtn, pressed && styles.pressed]}
        >
          <X size={15} color={theme.textMuted} strokeWidth={2.25} />
        </Pressable>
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
          styles.rowBody,
          pressed && recommendation.problemUrl && styles.pressed,
        ]}
      >
        <View style={styles.titleRow}>
          <ThemedText variant="heading" style={styles.flex1}>
            {recommendation.title}
          </ThemedText>
          {recommendation.problemUrl ? (
            <ExternalLink size={14} color={theme.textMuted} strokeWidth={2.25} />
          ) : null}
        </View>
        <ThemedText variant="small" themeColor="textSecondary">
          {recommendation.explanation}
        </ThemedText>
        <View style={styles.rowMeta}>
          {recommendation.platform ? (
            <PlatformBadge platform={recommendation.platform} size="sm" />
          ) : null}
          {recommendation.difficultyLabel ? (
            <ThemedText variant="smallBold" themeColor="textMuted">
              {recommendation.difficultyLabel}
            </ThemedText>
          ) : null}
          {recommendation.tags.length > 0 ? (
            <ThemedText variant="small" themeColor="textMuted">
              {recommendation.tags.join(' · ')}
            </ThemedText>
          ) : null}
        </View>
      </Pressable>
    </View>
  );
}

function FilterChip({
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
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? theme.accent : theme.backgroundElement,
          borderColor: selected ? theme.accent : theme.border,
        },
        pressed && styles.pressed,
      ]}
    >
      <ThemedText variant="smallBold" style={{ color: selected ? '#FFFFFF' : theme.textSecondary }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

function ProblemRow({ problem }: { problem: Problem }) {
  const theme = useTheme();

  return (
    <View
      style={[styles.row, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}
    >
      <View style={styles.rowBody}>
        <ThemedText variant="heading">{problem.title}</ThemedText>
        <ThemedText variant="small" themeColor="textSecondary">
          {problem.topics.join(' · ')}
        </ThemedText>
        <View style={styles.rowMeta}>
          <PlatformBadge platform={problem.platform} size="sm" />
          <DifficultyPill difficulty={problem.difficulty} size="sm" />
          <ThemedText variant="small" themeColor="textMuted">
            {problem.acceptance}% acceptance · ~{problem.estimatedMinutes} min
          </ThemedText>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.pill,
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.two + 2,
  },
  goalCard: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.lg,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  goalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  filterGroup: {
    gap: Spacing.two,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  topicRow: {
    flexDirection: 'row',
    gap: Spacing.two,
    paddingRight: Spacing.four,
  },
  chip: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  pressed: {
    opacity: 0.7,
  },
  section: {
    gap: Spacing.three,
  },
  list: {
    gap: Spacing.two,
  },
  row: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.md,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  recHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  recBadges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.one,
  },
  pill: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.pill,
    paddingVertical: 2,
    paddingHorizontal: Spacing.two,
  },
  dismissBtn: {
    padding: 2,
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
  rowBody: {
    gap: Spacing.one,
  },
  rowMeta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.two,
    marginTop: Spacing.one,
  },
});
