import { useQuery } from '@tanstack/react-query';
import { CalendarDays } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { PlatformBadge } from '@/components/platform-badge';
import { ScreenContainer } from '@/components/screen-container';
import { SectionHeader } from '@/components/section-header';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { fetchUpcomingContests } from '@/data/contests';
import { useTheme } from '@/hooks/use-theme';
import type { Contest } from '@/types';

export default function ContestsScreen() {
  const query = useQuery({
    queryKey: ['contests', 'upcoming'],
    queryFn: fetchUpcomingContests,
  });

  return (
    <ScreenContainer title="Contests" subtitle="Live schedules across all three judges">
      {query.isPending ? (
        <LoadingState label="Checking the contest schedule…" />
      ) : query.isError ? (
        <ErrorState
          message="The contest schedule could not be checked."
          onRetry={() => query.refetch()}
        />
      ) : query.data && query.data.length > 0 ? (
        <View style={styles.section}>
          <SectionHeader title="Upcoming" subtitle={`${query.data.length} contests scheduled`} />
          <View style={styles.list}>
            {query.data.map((contest) => (
              <ContestRow key={contest.id} contest={contest} />
            ))}
          </View>
        </View>
      ) : (
        <EmptyState
          icon={CalendarDays}
          title="No upcoming contests"
          description="Contest schedules will be listed here once the contest feed is connected in a later milestone. Nothing is fetched today."
          actionLabel="Check again"
          onAction={() => query.refetch()}
        />
      )}
    </ScreenContainer>
  );
}

function ContestRow({ contest }: { contest: Contest }) {
  const theme = useTheme();
  const start = new Date(contest.startsAt);

  return (
    <View
      style={[styles.row, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}
    >
      <View style={styles.rowBody}>
        <ThemedText variant="heading">{contest.name}</ThemedText>
        <ThemedText variant="small" themeColor="textSecondary">
          {start.toLocaleString(undefined, {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
          })}{' '}
          · {Math.floor(contest.durationMinutes / 60)}h {contest.durationMinutes % 60}m
        </ThemedText>
      </View>
      <PlatformBadge platform={contest.platform} size="sm" />
    </View>
  );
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
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.md,
    padding: Spacing.three,
  },
  rowBody: {
    flex: 1,
    gap: Spacing.half,
  },
});
