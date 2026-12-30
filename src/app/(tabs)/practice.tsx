import { useQuery } from '@tanstack/react-query';
import { Filter } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { DifficultyPill } from '@/components/difficulty-pill';
import { PlatformBadge } from '@/components/platform-badge';
import { ScreenContainer } from '@/components/screen-container';
import { SectionHeader } from '@/components/section-header';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { PROBLEMS_FIXTURE, TOPICS_FIXTURE } from '@/fixtures/problems';
import { useTheme } from '@/hooks/use-theme';
import { useCodeforcesStore } from '@/store/codeforces';
import type { Difficulty, Problem } from '@/types';

const DIFFICULTIES: readonly { key: Difficulty | 'all'; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'easy', label: 'Easy' },
  { key: 'medium', label: 'Medium' },
  { key: 'hard', label: 'Hard' },
];

export default function PracticeScreen() {
  const [difficulty, setDifficulty] = useState<Difficulty | 'all'>('all');
  const [topic, setTopic] = useState<string | null>(null);
  const theme = useTheme();
  const cfSnapshot = useCodeforcesStore((state) => state.snapshot);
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

  return (
    <ScreenContainer title="Practice" subtitle="Browse by difficulty and topic">
      <View style={styles.filterGroup}>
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
              <View
                key={sub.problemId}
                style={[
                  styles.row,
                  { backgroundColor: theme.backgroundElement, borderColor: theme.border },
                ]}
              >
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
            title="Problem set"
            subtitle={`${filtered.length} of ${problems?.length ?? 0} problems`}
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
