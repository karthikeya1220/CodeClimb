import { useQuery } from '@tanstack/react-query';
import { Circle, CircleCheck } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { DifficultyPill } from '@/components/difficulty-pill';
import { PlatformBadge } from '@/components/platform-badge';
import { ProgressBar } from '@/components/progress-bar';
import { ScreenContainer } from '@/components/screen-container';
import { SectionHeader } from '@/components/section-header';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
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
    <ScreenContainer title="Upsolve" subtitle="Revisit problems you did not fully solve">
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
          <ProgressBar
            value={doneCount}
            max={tasks.length}
            label="Reviewed today"
            trailingLabel={`${doneCount} / ${tasks.length}`}
          />

          {dueToday.length > 0 ? (
            <View style={styles.section}>
              <SectionHeader title="Due today" subtitle={`${dueToday.length} problems`} />
              <View style={styles.list}>
                {dueToday.map((task) => (
                  <RevisionRow
                    key={task.id}
                    task={task}
                    done={false}
                    onToggle={() => toggle(task)}
                  />
                ))}
              </View>
            </View>
          ) : null}

          {later.length > 0 ? (
            <View style={styles.section}>
              <SectionHeader title="Coming up" subtitle={`${later.length} problems`} />
              <View style={styles.list}>
                {later.map((task) => (
                  <RevisionRow
                    key={task.id}
                    task={task}
                    done={false}
                    onToggle={() => toggle(task)}
                  />
                ))}
              </View>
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
  onToggle,
}: {
  task: RevisionTask;
  done: boolean;
  onToggle: () => void;
}) {
  const theme = useTheme();

  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: done }}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: theme.backgroundElement, borderColor: theme.border },
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.icon}>
        {done ? (
          <CircleCheck size={20} color={theme.success} strokeWidth={2.25} />
        ) : (
          <Circle size={20} color={theme.textMuted} strokeWidth={2} />
        )}
      </View>

      <View style={styles.body}>
        <ThemedText variant="heading">{task.problemTitle}</ThemedText>
        <ThemedText variant="small" themeColor="textSecondary">
          {task.reason}
        </ThemedText>
        <View style={styles.meta}>
          <PlatformBadge platform={task.platform} size="sm" />
          <DifficultyPill difficulty={task.difficulty} size="sm" />
          <ThemedText variant="small" themeColor="textMuted">
            {dueLabel(task)} · review #{task.reviewRound}
          </ThemedText>
        </View>
      </View>
    </Pressable>
  );
}

function dueLabel(task: RevisionTask): string {
  if (task.dueInDays === 0) return 'Due today';
  if (task.dueInDays === 1) return 'Due tomorrow';
  return `Due in ${task.dueInDays} days`;
}

const styles = StyleSheet.create({
  section: {
    gap: Spacing.three,
  },
  list: {
    gap: Spacing.two,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.two,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.md,
    padding: Spacing.three,
  },
  icon: {
    paddingTop: Spacing.half,
  },
  body: {
    flex: 1,
    gap: Spacing.half,
  },
  meta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.two,
    marginTop: Spacing.one,
  },
  pressed: {
    opacity: 0.7,
  },
});
