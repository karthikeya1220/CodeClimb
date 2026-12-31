import { useSQLiteContext } from 'expo-sqlite';
import {
  Bell,
  BellOff,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  RefreshCw,
} from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Switch, View } from 'react-native';

import { CircleButton } from '@/components/circle-button';
import { ListRow } from '@/components/list-row';
import { ScreenContainer } from '@/components/screen-container';
import { SegmentedControl, type SegmentedOption } from '@/components/segmented-control';
import { EmptyState, LoadingState, Notice } from '@/components/states';
import { Card } from '@/components/surface';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, withAlpha } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { isContestCacheExpired } from '@/platforms/contests/cache';
import {
  classifyContestPhase,
  deduplicateContests,
  formatCountdown,
  formatDuration,
  isSafeContestUrl,
  sortContestsForPhase,
} from '@/platforms/contests/normalize';
import {
  computeReminderTimeUtc,
  formatReminderLead,
  makeContestKey,
  REMINDER_LEAD_OPTIONS,
  type ContestReminder,
  type ReminderLeadMinutes,
} from '@/platforms/contests/reminders';
import type { ContestItem, ContestPhase } from '@/platforms/contests/types';
import { useContestsStore } from '@/store/contests';
import { useRemindersStore } from '@/store/reminders';

const PHASE_OPTIONS: readonly SegmentedOption<ContestPhase>[] = [
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'ongoing', label: 'Ongoing' },
  { value: 'past', label: 'Past' },
];

const LEAD_OPTIONS: readonly SegmentedOption<string>[] = REMINDER_LEAD_OPTIONS.map((opt) => ({
  value: String(opt.minutes),
  label: opt.label.replace(' before', ''),
}));

function formatLocalStart(utcIso: string): string {
  const date = new Date(utcIso);
  if (Number.isNaN(date.getTime())) return 'Invalid date';
  return date.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatUpdated(iso: string | undefined): string {
  if (!iso) return 'Not synced';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function ContestsScreen() {
  const db = useSQLiteContext();
  const theme = useTheme();

  const slice = useContestsStore((state) => state.platforms.leetcode);
  const hydrated = useContestsStore((state) => state.hydrated);
  const hydrate = useContestsStore((state) => state.hydrate);
  const refreshAll = useContestsStore((state) => state.refreshAll);
  const refreshPlatform = useContestsStore((state) => state.refreshPlatform);

  const reminderSettings = useRemindersStore((state) => state.settings);
  const reminders = useRemindersStore((state) => state.reminders);
  const reminderError = useRemindersStore((state) => state.error);
  const remindersHydrated = useRemindersStore((state) => state.hydrated);
  const hydrateReminders = useRemindersStore((state) => state.hydrate);
  const updateReminderSettings = useRemindersStore((state) => state.updateSettings);
  const scheduleReminder = useRemindersStore((state) => state.scheduleReminder);
  const cancelReminder = useRemindersStore((state) => state.cancelReminder);
  const reconcileWithContests = useRemindersStore((state) => state.reconcileWithContests);

  const [phaseFilter, setPhaseFilter] = useState<ContestPhase>('upcoming');
  const [showSettings, setShowSettings] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!hydrated) {
      void hydrate(db);
    }
    if (!remindersHydrated) {
      void hydrateReminders(db);
    }
  }, [db, hydrated, hydrate, remindersHydrated, hydrateReminders]);

  useEffect(() => {
    if (!hydrated) return;
    const expired = !slice.snapshot || isContestCacheExpired(slice.snapshot.fetchedAt);
    if (expired && !slice.loading && !slice.error) {
      void refreshPlatform(db, 'leetcode');
    }
    // Intentionally keyed only on `hydrated` so failures don't retry-loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  // Reconcile only on authoritative `ok` results (including empty lists).
  useEffect(() => {
    if (!remindersHydrated) return;
    if (slice.lastFetchStatus === 'ok' && slice.snapshot && !slice.fromCache && !slice.error) {
      void reconcileWithContests(
        db,
        { leetcode: slice.snapshot },
        { leetcode: slice.lastFetchStatus },
      );
    }
  }, [
    db,
    slice.lastFetchStatus,
    slice.snapshot,
    slice.fromCache,
    slice.error,
    remindersHydrated,
    reconcileWithContests,
  ]);

  const scheduledCount = Object.keys(reminders).length;

  const visibleContests = useMemo(() => {
    if (!slice.snapshot) return [];
    const deduped = deduplicateContests(slice.snapshot.contests);
    const inPhase = deduped.filter(
      (item) => classifyContestPhase(item.startAtUtc, item.endAtUtc, nowMs) === phaseFilter,
    );
    return sortContestsForPhase(inPhase, phaseFilter);
  }, [slice.snapshot, phaseFilter, nowMs]);

  const freshnessLabel = slice.loading
    ? 'Syncing…'
    : slice.error
      ? 'Error'
      : !slice.snapshot
        ? 'Unavailable'
        : slice.fromCache
          ? 'Cached'
          : 'Updated';

  return (
    <ScreenContainer
      title="Contests"
      tabBarSpace
      trailing={
        <CircleButton
          size={40}
          onPress={() => void refreshAll(db)}
          disabled={slice.loading}
          accessibilityLabel="Refresh LeetCode contests"
        >
          {slice.loading ? (
            <ActivityIndicator size="small" color={theme.strong} />
          ) : (
            <RefreshCw size={17} color={theme.strong} strokeWidth={1.75} />
          )}
        </CircleButton>
      }
    >
      {/* Compact single-line status + reminder toggle */}
      <View style={styles.metaBar}>
        <View style={styles.metaLeft}>
          <View
            style={[
              styles.statusDot,
              {
                backgroundColor: slice.error
                  ? theme.danger
                  : slice.fromCache
                    ? theme.warning
                    : slice.snapshot
                      ? theme.success
                      : theme.textMuted,
              },
            ]}
          />
          <ThemedText variant="small" themeColor="textSecondary">
            {freshnessLabel} · {formatUpdated(slice.snapshot?.fetchedAt)}
          </ThemedText>
        </View>
        <Pressable
          onPress={() => setShowSettings((prev) => !prev)}
          accessibilityRole="button"
          accessibilityState={{ expanded: showSettings }}
          style={({ pressed }) => [styles.reminderToggle, pressed && styles.pressed]}
        >
          {reminderSettings.enabled ? (
            <Bell size={13} color={theme.text} strokeWidth={1.75} />
          ) : (
            <BellOff size={13} color={theme.textMuted} strokeWidth={1.75} />
          )}
          <ThemedText
            variant="smallBold"
            themeColor={reminderSettings.enabled ? 'text' : 'textMuted'}
          >
            {reminderSettings.enabled ? `${scheduledCount}` : 'Alerts'}
          </ThemedText>
          {showSettings ? (
            <ChevronUp size={13} color={theme.textMuted} strokeWidth={1.75} />
          ) : (
            <ChevronDown size={13} color={theme.textMuted} strokeWidth={1.75} />
          )}
        </Pressable>
      </View>

      {/* Collapsible reminder preferences */}
      {showSettings ? (
        <Card style={styles.settingsCard}>
          <View style={styles.settingRow}>
            <View style={styles.settingText}>
              <ThemedText variant="heading">Contest alerts</ThemedText>
              <ThemedText variant="small" themeColor="textMuted">
                Local notifications only
              </ThemedText>
            </View>
            <Switch
              value={reminderSettings.enabled}
              onValueChange={(value) => void updateReminderSettings(db, { enabled: value })}
              accessibilityLabel="Enable contest reminders"
              trackColor={{ false: theme.backgroundSelected, true: withAlpha(theme.accent, 0.55) }}
              ios_backgroundColor={theme.backgroundSelected}
              thumbColor={reminderSettings.enabled ? theme.backgroundElement : theme.textMuted}
            />
          </View>
          <SegmentedControl
            options={LEAD_OPTIONS}
            value={String(reminderSettings.defaultLeadMinutes)}
            onChange={(value) =>
              void updateReminderSettings(db, {
                defaultLeadMinutes: Number(value) as ReminderLeadMinutes,
              })
            }
            accessibilityLabel="Default reminder timing"
          />
          {reminderError ? (
            <ThemedText variant="small" themeColor="danger">
              {reminderError}
            </ThemedText>
          ) : null}
        </Card>
      ) : null}

      {/* Native-style phase control */}
      <SegmentedControl
        options={PHASE_OPTIONS}
        value={phaseFilter}
        onChange={setPhaseFilter}
        accessibilityLabel="Filter contests by phase"
      />

      {slice.error ? (
        <Notice tone="error">
          <ThemedText variant="small" themeColor="danger">
            {slice.error}
          </ThemedText>
        </Notice>
      ) : null}

      {!slice.snapshot && slice.loading ? (
        <LoadingState label="Loading LeetCode contests…" />
      ) : visibleContests.length > 0 ? (
        <Card padded={false}>
          {visibleContests.map((contest, index) => {
            const key = makeContestKey(contest.platform, contest.id);
            const reminder = reminders[key] ?? null;
            const canRemind =
              phaseFilter === 'upcoming' &&
              reminderSettings.enabled &&
              computeReminderTimeUtc(
                contest.startAtUtc,
                reminderSettings.defaultLeadMinutes,
                nowMs,
              ) !== null;
            return (
              <ContestRow
                key={key}
                contest={contest}
                phase={phaseFilter}
                nowMs={nowMs}
                divider={index > 0}
                reminder={reminder}
                canSchedule={canRemind}
                defaultLeadLabel={formatReminderLead(reminderSettings.defaultLeadMinutes)}
                onToggleReminder={() => {
                  if (reminder) {
                    void cancelReminder(db, key);
                  } else {
                    void scheduleReminder(db, contest);
                  }
                }}
              />
            );
          })}
        </Card>
      ) : slice.error && !slice.snapshot ? (
        <EmptyState
          icon={CalendarDays}
          title="Contest source unavailable"
          description="Could not load schedules from LeetCode. Try again later."
          actionLabel="Retry"
          onAction={() => void refreshAll(db)}
        />
      ) : (
        <EmptyState
          icon={CalendarDays}
          title={`No ${phaseFilter} contests`}
          description={
            slice.error
              ? 'The latest refresh failed, so this list may be incomplete.'
              : `No ${phaseFilter} LeetCode contests right now.`
          }
          actionLabel="Refresh"
          onAction={() => void refreshAll(db)}
        />
      )}

      <ThemedText variant="small" themeColor="textMuted">
        LeetCode contest schedules use an undocumented public GraphQL endpoint. Local alerts stay on
        this device.
      </ThemedText>
    </ScreenContainer>
  );
}

function ContestRow({
  contest,
  phase,
  nowMs,
  divider,
  reminder,
  canSchedule,
  defaultLeadLabel,
  onToggleReminder,
}: {
  contest: ContestItem;
  phase: ContestPhase;
  nowMs: number;
  divider: boolean;
  reminder: ContestReminder | null;
  canSchedule: boolean;
  defaultLeadLabel: string;
  onToggleReminder: () => void;
}) {
  const theme = useTheme();
  const startMs = Date.parse(contest.startAtUtc);
  const endMs = Date.parse(contest.endAtUtc);
  const canOpen = isSafeContestUrl(contest.platform, contest.url);
  const url = canOpen ? contest.url : null;

  const countdown =
    phase === 'upcoming'
      ? formatCountdown(startMs, nowMs)
      : phase === 'ongoing'
        ? formatCountdown(endMs, nowMs)
        : null;

  const showReminder = phase === 'upcoming' && (reminder !== null || canSchedule);

  return (
    <ListRow
      divider={divider}
      onPress={url ? () => void Linking.openURL(url) : undefined}
      accessibilityRole={url ? 'link' : 'text'}
      title={
        <ThemedText variant="heading" numberOfLines={1}>
          {contest.name}
        </ThemedText>
      }
      subtitle={
        <ThemedText variant="small" themeColor="textMuted" numberOfLines={1}>
          {formatLocalStart(contest.startAtUtc)} · {formatDuration(contest.durationSeconds)}
        </ThemedText>
      }
      trailing={
        <View style={styles.trailingCol}>
          {countdown ? (
            <ThemedText
              variant="code"
              style={{ color: phase === 'ongoing' ? theme.success : theme.text }}
            >
              {countdown}
            </ThemedText>
          ) : null}
          {showReminder ? (
            <Pressable
              onPress={onToggleReminder}
              hitSlop={8}
              accessibilityLabel={
                reminder
                  ? `Cancel reminder for ${contest.name}`
                  : `Remind me ${defaultLeadLabel} before ${contest.name}`
              }
              accessibilityRole="button"
              accessibilityState={{ checked: reminder !== null }}
              style={({ pressed }) => [
                styles.bellBtn,
                reminder && { backgroundColor: theme.backgroundSelected },
                pressed && styles.pressed,
              ]}
            >
              {reminder ? (
                <Bell size={14} color={theme.text} strokeWidth={2} />
              ) : (
                <BellOff size={14} color={theme.textMuted} strokeWidth={1.75} />
              )}
            </Pressable>
          ) : url ? (
            <ExternalLink size={14} color={theme.textMuted} strokeWidth={1.75} />
          ) : null}
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  metaBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    marginTop: -Spacing.two,
  },
  metaLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  reminderToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
  settingsCard: {
    gap: Spacing.three,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  settingText: {
    flex: 1,
    gap: 2,
  },
  trailingCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  bellBtn: {
    width: 30,
    height: 30,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: {
    opacity: 0.55,
  },
  pressed: {
    opacity: 0.6,
  },
});
