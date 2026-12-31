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

import { FilterChip } from '@/components/filter-chip';
import { ListRow } from '@/components/list-row';
import { PlatformBadge } from '@/components/platform-badge';
import { ScreenContainer } from '@/components/screen-container';
import { SectionHeader } from '@/components/section-header';
import { EmptyState, LoadingState, Notice } from '@/components/states';
import { Card } from '@/components/surface';
import { ThemedText } from '@/components/themed-text';
import { Hairline, Radius, Spacing, withAlpha } from '@/constants/theme';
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
} from '@/platforms/contests/reminders';
import type { ContestItem, ContestPhase } from '@/platforms/contests/types';
import { useContestsStore } from '@/store/contests';
import { useRemindersStore } from '@/store/reminders';

const PHASE_FILTERS: readonly { key: ContestPhase; label: string }[] = [
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'ongoing', label: 'Ongoing' },
  { key: 'past', label: 'Past' },
];

function formatLocalStart(utcIso: string): string {
  const date = new Date(utcIso);
  if (Number.isNaN(date.getTime())) return 'Invalid date';
  return date.toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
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
  // Single shared 1-second clock drives all visible countdowns & phase transitions.
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, []);

  // Cache-first hydrate on mount.
  useEffect(() => {
    if (!hydrated) {
      void hydrate(db);
    }
    if (!remindersHydrated) {
      void hydrateReminders(db);
    }
  }, [db, hydrated, hydrate, remindersHydrated, hydrateReminders]);

  // Refresh LeetCode contests if cache is missing or expired (once after hydration).
  useEffect(() => {
    if (!hydrated) return;
    const expired = !slice.snapshot || isContestCacheExpired(slice.snapshot.fetchedAt);
    if (expired && !slice.loading && !slice.error) {
      void refreshPlatform(db, 'leetcode');
    }
    // Intentionally keyed only on `hydrated` so failures don't retry-loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  // Reconcile scheduled reminders only on an authoritative `ok` fetch result
  // (including an authoritative empty contest list). Cached/failed/timed-out/
  // malformed responses never cancel existing reminders.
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
          : 'Fresh';

  const freshnessColor = slice.error
    ? theme.danger
    : slice.fromCache
      ? theme.warning
      : slice.snapshot
        ? theme.success
        : theme.textMuted;

  return (
    <ScreenContainer
      title="Contests"
      subtitle="LeetCode schedule in your local timezone"
      tabBarSpace
      trailing={
        <Pressable
          onPress={() => void refreshAll(db)}
          disabled={slice.loading}
          accessibilityLabel="Refresh LeetCode contests"
          accessibilityRole="button"
          accessibilityState={{ disabled: slice.loading, busy: slice.loading }}
          style={({ pressed }) => [
            styles.refreshBtn,
            { backgroundColor: theme.backgroundElement, borderColor: theme.border },
            slice.loading && styles.disabled,
            pressed && styles.pressed,
          ]}
        >
          {slice.loading ? (
            <ActivityIndicator size="small" color={theme.accent} />
          ) : (
            <RefreshCw size={15} color={theme.text} strokeWidth={2.25} />
          )}
          <ThemedText variant="smallBold">Refresh</ThemedText>
        </Pressable>
      }
    >
      {/* Source freshness */}
      <Card>
        <View style={styles.statusRow}>
          <View style={styles.statusLeft}>
            <PlatformBadge platform="leetcode" size="md" />
            <ThemedText variant="small" themeColor="textMuted">
              {formatUpdated(slice.snapshot?.fetchedAt)}
            </ThemedText>
          </View>
          <ThemedText variant="smallBold" style={{ color: freshnessColor }}>
            {freshnessLabel}
          </ThemedText>
        </View>
      </Card>

      {/* Local reminder settings (collapsible) */}
      <Card style={styles.reminderCard}>
        <Pressable
          onPress={() => setShowSettings((prev) => !prev)}
          accessibilityRole="button"
          accessibilityLabel={showSettings ? 'Hide reminder settings' : 'Show reminder settings'}
          accessibilityState={{ expanded: showSettings }}
          style={({ pressed }) => [styles.reminderHeader, pressed && styles.pressed]}
        >
          <View style={styles.reminderTitleRow}>
            {reminderSettings.enabled ? (
              <Bell size={16} color={theme.accent} strokeWidth={2.25} />
            ) : (
              <BellOff size={16} color={theme.textMuted} strokeWidth={2.25} />
            )}
            <ThemedText variant="heading">Local reminders</ThemedText>
          </View>
          <View style={styles.reminderHeaderEnd}>
            <ThemedText variant="small" themeColor="textSecondary">
              {reminderSettings.enabled ? `${scheduledCount} scheduled` : 'Off'}
            </ThemedText>
            <ThemedText variant="smallBold" themeColor="textSecondary">
              {showSettings ? 'Hide' : 'Settings'}
            </ThemedText>
            {showSettings ? (
              <ChevronUp size={15} color={theme.textMuted} strokeWidth={2.25} />
            ) : (
              <ChevronDown size={15} color={theme.textMuted} strokeWidth={2.25} />
            )}
          </View>
        </Pressable>

        {showSettings ? (
          <View style={styles.settingsBody}>
            <View style={styles.settingRow}>
              <View style={styles.settingText}>
                <ThemedText variant="heading">Enable contest reminders</ThemedText>
                <ThemedText variant="small" themeColor="textSecondary">
                  Uses local device notifications only (no account data sent).
                </ThemedText>
              </View>
              <Switch
                value={reminderSettings.enabled}
                onValueChange={(value) => void updateReminderSettings(db, { enabled: value })}
                accessibilityLabel="Enable contest reminders"
                trackColor={{ false: theme.backgroundSelected, true: withAlpha(theme.accent, 0.6) }}
                ios_backgroundColor={theme.backgroundSelected}
                thumbColor={reminderSettings.enabled ? theme.backgroundElement : theme.textMuted}
              />
            </View>

            <View style={styles.filterGroup}>
              <ThemedText variant="label" themeColor="textMuted">
                Default timing
              </ThemedText>
              <View style={styles.chipRow}>
                {REMINDER_LEAD_OPTIONS.map((option) => (
                  <FilterChip
                    key={option.minutes}
                    label={option.label}
                    selected={reminderSettings.defaultLeadMinutes === option.minutes}
                    onPress={() =>
                      void updateReminderSettings(db, { defaultLeadMinutes: option.minutes })
                    }
                  />
                ))}
              </View>
            </View>
          </View>
        ) : null}

        {reminderError ? (
          <Notice tone="error">
            <ThemedText variant="small" themeColor="danger">
              {reminderError}
            </ThemedText>
          </Notice>
        ) : null}
      </Card>

      {/* Phase filter */}
      <View style={styles.chipRow}>
        {PHASE_FILTERS.map((option) => (
          <FilterChip
            key={option.key}
            label={option.label}
            selected={phaseFilter === option.key}
            onPress={() => setPhaseFilter(option.key)}
          />
        ))}
      </View>

      {/* Visible source error (never swallowed) */}
      {slice.error ? (
        <Notice tone="error">
          <ThemedText variant="small" themeColor="danger">
            {slice.error}
          </ThemedText>
        </Notice>
      ) : null}

      {/* Contest list / loading / empty states */}
      {!slice.snapshot && slice.loading ? (
        <LoadingState label="Loading LeetCode contests…" />
      ) : visibleContests.length > 0 ? (
        <View style={styles.section}>
          <SectionHeader
            title={
              phaseFilter === 'upcoming'
                ? 'Upcoming contests'
                : phaseFilter === 'ongoing'
                  ? 'Ongoing contests'
                  : 'Recent past contests'
            }
            subtitle={`${visibleContests.length} shown · local device time`}
          />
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
        </View>
      ) : slice.error && !slice.snapshot ? (
        <EmptyState
          icon={CalendarDays}
          title="Contest source unavailable"
          description="Could not load schedules from LeetCode. Try refreshing again later."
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
        LeetCode contest schedules use an undocumented public GraphQL endpoint; availability may
        vary. Reminders are local device notifications only.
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
      title={<ThemedText variant="heading">{contest.name}</ThemedText>}
      subtitle={
        countdown ? (
          <View style={styles.countdownRow}>
            <ThemedText variant="eyebrow" themeColor="textMuted">
              {phase === 'ongoing' ? 'Ends in' : 'Starts in'}
            </ThemedText>
            <ThemedText
              variant="metric"
              numberOfLines={1}
              style={{ color: phase === 'ongoing' ? theme.success : theme.text }}
            >
              {countdown}
            </ThemedText>
          </View>
        ) : undefined
      }
      meta={
        <>
          <PlatformBadge platform="leetcode" size="sm" />
          <ThemedText variant="small" themeColor="textMuted">
            {formatLocalStart(contest.startAtUtc)} · {formatDuration(contest.durationSeconds)}
          </ThemedText>
        </>
      }
      trailing={
        showReminder ? (
          <ReminderPill
            active={reminder !== null}
            label={reminder ? formatReminderLead(reminder.leadMinutes) : 'Remind'}
            accessibilityLabel={
              reminder
                ? `Cancel reminder for ${contest.name}`
                : `Remind me ${defaultLeadLabel} before ${contest.name}`
            }
            onPress={onToggleReminder}
          />
        ) : url ? (
          <ExternalLink size={15} color={theme.textMuted} strokeWidth={2} />
        ) : undefined
      }
    />
  );
}

/** On/off reminder control: ink when armed, quiet hairline when not. */
function ReminderPill({
  active,
  label,
  accessibilityLabel,
  onPress,
}: {
  active: boolean;
  label: string;
  accessibilityLabel: string;
  onPress: () => void;
}) {
  const theme = useTheme();

  return (
    <Pressable
      onPress={onPress}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      accessibilityState={{ checked: active }}
      style={({ pressed }) => [
        styles.remindPill,
        active
          ? { backgroundColor: theme.primaryBg }
          : {
              backgroundColor: theme.backgroundSecondary,
              borderColor: theme.borderStrong,
              borderWidth: Hairline,
            },
        pressed && styles.pressed,
      ]}
    >
      {active ? (
        <Bell size={13} color={theme.primaryText} strokeWidth={2.25} />
      ) : (
        <BellOff size={13} color={theme.textSecondary} strokeWidth={2.25} />
      )}
      <ThemedText
        variant="smallBold"
        numberOfLines={1}
        style={{ color: active ? theme.primaryText : theme.textSecondary }}
      >
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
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
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  statusLeft: {
    gap: 2,
  },
  reminderCard: {
    gap: Spacing.stack,
  },
  reminderHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  reminderTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    flexShrink: 1,
  },
  reminderHeaderEnd: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  settingsBody: {
    gap: Spacing.stack,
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
    minWidth: 0,
  },
  filterGroup: {
    gap: Spacing.stack,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  section: {
    gap: Spacing.stack,
  },
  countdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  remindPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: Radius.pill,
    paddingVertical: 6,
    paddingHorizontal: 11,
  },
  disabled: {
    opacity: 0.6,
  },
  pressed: {
    opacity: 0.7,
  },
});
