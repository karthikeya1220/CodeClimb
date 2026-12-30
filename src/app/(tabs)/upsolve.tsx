import { useQuery } from '@tanstack/react-query';
import { Circle, CircleCheck } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { DifficultyPill } from '@/components/difficulty-pill';
import { ListRow } from '@/components/list-row';
import { PlatformBadge } from '@/components/platform-badge';
import { ProgressBar } from '@/components/progress-bar';
import { ScreenContainer } from '@/components/screen-container';
import { SectionHeader } from '@/components/section-header';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Card } from '@/components/surface';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { REVISION_TASKS_FIXTURE } from '@/fixtures/upsolve';
import { useTheme } from '@/hooks/use-theme';
import type { RevisionTask } from '@/types';

export default function UpsolveScreen() {
  const query = useQuery({
    queryKey: ['revision-tasks'],
    queryFn: async (): Promise<RevisionTask[]> => REVISION_TASKS_FIXTURE,
  });

  const [completed, setCompleted] = useState<Record<string, boolean>>({});
  const tasks = query.data ?? [];
  const doneCount = tasks.filter((task) => completed[task.id]).length;

  const toggle = (task: RevisionTask) => {
    setCompleted((current) => ({ ...current, [task.id]: !current[task.id] }));
  };

  const dueToday = tasks.filter((task) => task.dueInDays === 0 && !completed[task.id]);
  const later = tasks.filter((task) => task.dueInDays > 0 && !completed[task.id]);

  return (
    <ScreenContainer
      title="Upsolve"
      subtitle="Revisit problems you did not fully solve"
      tabBarSpace
    >
      {query.isPending ? (
        <LoadingState label="Loading your revision queue…" />
      ) : query.isError ? (
        <ErrorState
          message="Your revision queue could not be loaded."
          onRetry={() => query.refetch()}
        />
      ) : tasks.length === 0 ? (
        <EmptyState
          title="Nothing to revise"
          description="Problems you attempt will queue here for a spaced review."
        />
      ) : doneCount === tasks.length ? (
        <EmptyState
          title="All caught up"
          description="You have reviewed every problem in your queue. Keep the streak going."
        />
      ) : (
        <>
          {/* Daily review progress */}
          <Card style={styles.progressCard}>
            <ThemedText variant="eyebrow" themeColor="textMuted" style={styles.uppercase}>
              Daily review
            </ThemedText>
            <ProgressBar
              value={doneCount}
              max={tasks.length}
              label="Reviewed today"
              trailingLabel={`${doneCount} / ${tasks.length}`}
            />
          </Card>

          {dueToday.length > 0 ? (
            <View style={styles.section}>
              <SectionHeader title="Due today" subtitle={`${dueToday.length} problems`} />
              <Card padded={false}>
                {dueToday.map((task, index) => (
                  <RevisionRow
                    key={task.id}
                    task={task}
                    divider={index > 0}
                    done={false}
                    onToggle={() => toggle(task)}
                  />
                ))}
              </Card>
            </View>
          ) : null}

          {later.length > 0 ? (
            <View style={styles.section}>
              <SectionHeader title="Coming up" subtitle={`${later.length} problems`} />
              <Card padded={false}>
                {later.map((task, index) => (
                  <RevisionRow
                    key={task.id}
                    task={task}
                    divider={index > 0}
                    done={false}
                    onToggle={() => toggle(task)}
                  />
                ))}
              </Card>
            </View>
          ) : null}
        </>
      )}
    </ScreenContainer>
  );
}

function RevisionRow({
  task,
  done,
  divider,
  onToggle,
}: {
  task: RevisionTask;
  done: boolean;
  divider: boolean;
  onToggle: () => void;
}) {
  const theme = useTheme();

  return (
    <ListRow
      divider={divider}
      onPress={onToggle}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: done }}
      leading={
        done ? (
          <CircleCheck size={20} color={theme.success} strokeWidth={2.25} />
        ) : (
          <Circle size={20} color={theme.textMuted} strokeWidth={2} />
        )
      }
      title={
        <ThemedText
          variant="heading"
          style={done ? { textDecorationLine: 'line-through', color: theme.textMuted } : undefined}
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
          <PlatformBadge platform={task.platform} size="sm" />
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
}

function dueLabel(task: RevisionTask): string {
  if (task.dueInDays === 0) return 'Due today';
  if (task.dueInDays === 1) return 'Due tomorrow';
  return `Due in ${task.dueInDays} days`;
}

const styles = StyleSheet.create({
  uppercase: {
    textTransform: 'uppercase',
  },
  progressCard: {
    gap: Spacing.two,
  },
  section: {
    gap: Spacing.stack,
  },
});
