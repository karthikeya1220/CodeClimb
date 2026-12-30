import { useQuery } from '@tanstack/react-query';
import { ExternalLink, Filter, RefreshCw, Sparkles, X } from 'lucide-react-native';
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
      subtitle="Deterministic recommendations & practice catalog"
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
                  ? 'Accepted today in synced Codeforces & LeetCode feeds'
                  : 'Sync Codeforces or LeetCode to track daily progress'
              }
            />
            {solvedToday === null ? (
              <ThemedText variant="small" themeColor="textSecondary">
                Syncing is required — this count only appears once a Codeforces or LeetCode feed is
                linked and refreshed.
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
                : 'Link and sync Codeforces or LeetCode from your Profile to generate grounded recommendations.'
            }
            actionLabel={daily.hasEnoughData ? 'Restore' : undefined}
            onAction={daily.hasEnoughData ? handleRefreshRecommendations : undefined}
          />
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
          <Card padded={false}>
            {cfRecentSolved.map((sub, index) => (
              <ListRow
                key={sub.problemId}
                divider={index > 0}
                title={
                  <ThemedText variant="heading">
                    {sub.contestId
                      ? `${sub.contestId}${sub.problemIndex}. `
                      : `${sub.problemIndex}. `}
                    {sub.problemName}
                  </ThemedText>
                }
                subtitle={
                  <ThemedText variant="small" themeColor="textSecondary">
                    {sub.tags.length > 0 ? sub.tags.slice(0, 4).join(' · ') : 'No tags'}
                  </ThemedText>
                }
                meta={
                  <>
                    <PlatformBadge platform="codeforces" size="sm" />
                    <ThemedText variant="small" themeColor="textMuted">
                      {sub.problemRating !== null ? `★ ${sub.problemRating} · ` : ''}
                      {sub.programmingLanguage}
                    </ThemedText>
                  </>
                }
              />
            ))}
          </Card>
        </View>
      ) : null}

      {/* Sample problem catalog (Task 001 fixture, clearly labeled) */}
      <View style={styles.section}>
        <SectionHeader
          title="Sample problem catalog"
          subtitle="Task 001 fixture list for browsing by difficulty and topic"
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
          {recommendation.platform ? (
            <PlatformBadge platform={recommendation.platform} size="sm" onDark />
          ) : null}
          {recommendation.difficultyLabel ? (
            <ThemedText variant="smallBold" themeColor="inverseSecondary">
              {recommendation.difficultyLabel}
            </ThemedText>
          ) : null}
          {recommendation.tags.length > 0 ? (
            <ThemedText variant="small" themeColor="inverseMuted" numberOfLines={1}>
              {recommendation.tags.join(' · ')}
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
          {recommendation.platform ? (
            <PlatformBadge platform={recommendation.platform} size="sm" />
          ) : null}
          {recommendation.difficultyLabel ? (
            <ThemedText variant="smallBold" themeColor="textMuted">
              {recommendation.difficultyLabel}
            </ThemedText>
          ) : null}
          {recommendation.tags.length > 0 ? (
            <ThemedText variant="small" themeColor="textMuted" numberOfLines={1}>
              {recommendation.tags.join(' · ')}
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
          <PlatformBadge platform={problem.platform} size="sm" />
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
