import { useSQLiteContext } from 'expo-sqlite';
import { Bell, BellOff, CalendarDays, ExternalLink, RefreshCw } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from 'react-native';

import { PlatformBadge } from '@/components/platform-badge';
import { ScreenContainer } from '@/components/screen-container';
import { SectionHeader } from '@/components/section-header';
import { EmptyState, LoadingState } from '@/components/states';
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
} from '@/platforms/contests/reminders';
import type { ContestItem, ContestPhase, ContestSnapshot } from '@/platforms/contests/types';
import { useContestsStore } from '@/store/contests';
import { useRemindersStore } from '@/store/reminders';
import type { PlatformId } from '@/types';

const PLATFORM_FILTERS: readonly { key: PlatformId | 'all'; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'codeforces', label: 'Codeforces' },
  { key: 'leetcode', label: 'LeetCode' },
  { key: 'codechef', label: 'CodeChef' },
];

const PHASE_FILTERS: readonly { key: ContestPhase; label: string }[] = [
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'ongoing', label: 'Ongoing' },
  { key: 'past', label: 'Past' },
];

const PLATFORMS: readonly PlatformId[] = ['codeforces', 'leetcode', 'codechef'];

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

  const platforms = useContestsStore((state) => state.platforms);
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

  const [platformFilter, setPlatformFilter] = useState<PlatformId | 'all'>('all');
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

  // Refresh any platform whose cache is missing or older than TTL (once after hydration).
  useEffect(() => {
    if (!hydrated) return;
    for (const platform of PLATFORMS) {
      const slice = platforms[platform];
      const expired = !slice.snapshot || isContestCacheExpired(slice.snapshot.fetchedAt);
      if (expired && !slice.loading && !slice.error) {
        void refreshPlatform(db, platform);
      }
    }
    // Intentionally keyed only on `hydrated` so failed platforms don't loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  // Reconcile scheduled reminders whenever fresh (non-cached) snapshots arrive.
  useEffect(() => {
    if (!remindersHydrated) return;
    const fresh: Partial<Record<PlatformId, ContestSnapshot>> = {};
    for (const platform of PLATFORMS) {
      const slice = platforms[platform];
      if (slice.snapshot && !slice.fromCache && !slice.error) {
        fresh[platform] = slice.snapshot;
      }
    }
    if (Object.keys(fresh).length > 0) {
      void reconcileWithContests(db, fresh);
    }
  }, [db, platforms, remindersHydrated, reconcileWithContests]);

  const anyLoading = PLATFORMS.some((platform) => platforms[platform].loading);
  const scheduledCount = Object.keys(reminders).length;

  const visibleContests = useMemo(() => {
    const targetPlatforms = platformFilter === 'all' ? PLATFORMS : [platformFilter];
    const combined: ContestItem[] = [];
    for (const platform of targetPlatforms) {
      const snapshot = platforms[platform].snapshot;
      if (snapshot) {
        combined.push(...snapshot.contests);
      }
    }
    const deduped = deduplicateContests(combined);
    const inPhase = deduped.filter(
      (item) => classifyContestPhase(item.startAtUtc, item.endAtUtc, nowMs) === phaseFilter,
    );
    return sortContestsForPhase(inPhase, phaseFilter);
  }, [platforms, platformFilter, phaseFilter, nowMs]);

  const selectedErrors = useMemo(() => {
    const targetPlatforms = platformFilter === 'all' ? PLATFORMS : [platformFilter];
    return targetPlatforms
      .map((platform) => ({ platform, error: platforms[platform].error }))
      .filter((entry): entry is { platform: PlatformId; error: string } => Boolean(entry.error));
  }, [platforms, platformFilter]);

  const hasAnySnapshot = (platformFilter === 'all' ? PLATFORMS : [platformFilter]).some(
    (platform) => platforms[platform].snapshot !== null,
  );

  const card = { backgroundColor: theme.backgroundElement, borderColor: theme.border };

  return (
    <ScreenContainer
      title="Contests"
      subtitle="Schedules shown in your local timezone"
      trailing={
        <Pressable
          onPress={() => void refreshAll(db)}
          disabled={anyLoading}
          accessibilityLabel="Refresh all contests"
          accessibilityRole="button"
          accessibilityState={{ disabled: anyLoading, busy: anyLoading }}
          style={({ pressed }) => [
            styles.refreshBtn,
            { backgroundColor: theme.backgroundElement, borderColor: theme.border },
            anyLoading && styles.disabled,
            pressed && styles.pressed,
          ]}
        >
          {anyLoading ? (
            <ActivityIndicator size="small" color={theme.accent} />
          ) : (
            <RefreshCw size={15} color={theme.text} strokeWidth={2.25} />
          )}
          <ThemedText variant="smallBold">Refresh</ThemedText>
        </Pressable>
      }
    >
      {/* Source freshness summary */}
      <View style={[styles.statusCard, card]}>
        {PLATFORMS.map((platform) => {
          const slice = platforms[platform];
          const label = slice.loading
            ? 'Syncing…'
            : slice.error
              ? 'Error'
              : !slice.snapshot
                ? 'Unavailable'
                : slice.fromCache
                  ? 'Cached'
                  : 'Fresh';
          const color = slice.error
            ? theme.danger
            : slice.fromCache
              ? theme.warning
              : slice.snapshot
                ? theme.success
                : theme.textMuted;
          return (
            <View key={platform} style={styles.statusCol}>
              <PlatformBadge platform={platform} size="sm" />
              <ThemedText variant="smallBold" style={{ color }}>
                {label}
              </ThemedText>
              <ThemedText variant="small" themeColor="textMuted" numberOfLines={1}>
                {formatUpdated(slice.snapshot?.fetchedAt)}
              </ThemedText>
            </View>
          );
        })}
      </View>

      {/* Local reminder settings card */}
      <View style={[styles.reminderCard, card]}>
        <Pressable
          onPress={() => setShowSettings((prev) => !prev)}
          accessibilityRole="button"
          style={styles.reminderHeader}
        >
          <View style={styles.reminderTitleRow}>
            {reminderSettings.enabled ? (
              <Bell size={16} color={theme.accent} strokeWidth={2.25} />
            ) : (
              <BellOff size={16} color={theme.textMuted} strokeWidth={2.25} />
            )}
            <ThemedText variant="smallBold">
              Local reminders · {reminderSettings.enabled ? `${scheduledCount} scheduled` : 'Off'}
            </ThemedText>
          </View>
          <ThemedText variant="smallBold" themeColor="accent">
            {showSettings ? 'Hide' : 'Settings'}
          </ThemedText>
        </Pressable>

        {showSettings ? (
          <View style={styles.settingsBody}>
            <View style={styles.settingRow}>
              <View style={styles.settingText}>
                <ThemedText variant="smallBold">Enable contest reminders</ThemedText>
                <ThemedText variant="small" themeColor="textMuted">
                  Uses local device notifications only (no account data sent).
                </ThemedText>
              </View>
              <Switch
                value={reminderSettings.enabled}
                onValueChange={(value) => void updateReminderSettings(db, { enabled: value })}
                trackColor={{ false: theme.backgroundSelected, true: withAlpha(theme.accent, 0.6) }}
                thumbColor={reminderSettings.enabled ? theme.accent : theme.textMuted}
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

            <View style={styles.filterGroup}>
              <ThemedText variant="label" themeColor="textMuted">
                Platforms
              </ThemedText>
              <View style={styles.chipRow}>
                {PLATFORMS.map((platform) => (
                  <FilterChip
                    key={platform}
                    label={platform}
                    selected={reminderSettings.platforms[platform]}
                    onPress={() =>
                      void updateReminderSettings(db, {
                        platforms: { [platform]: !reminderSettings.platforms[platform] },
                      })
                    }
                  />
                ))}
              </View>
            </View>
          </View>
        ) : null}

        {reminderError ? (
          <ThemedText variant="small" themeColor="danger" accessibilityRole="alert">
            {reminderError}
          </ThemedText>
        ) : null}
      </View>

      {/* Platform filters */}
      <View style={styles.filterGroup}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          {PLATFORM_FILTERS.map((option) => (
            <FilterChip
              key={option.key}
              label={option.label}
              selected={platformFilter === option.key}
              onPress={() => setPlatformFilter(option.key)}
            />
          ))}
        </ScrollView>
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
      </View>

      {/* Visible source errors (never swallowed) */}
      {selectedErrors.map((entry) => (
        <View
          key={entry.platform}
          style={[
            styles.errorBanner,
            { backgroundColor: withAlpha(theme.danger, 0.12), borderColor: theme.danger },
          ]}
          accessibilityRole="alert"
        >
          <ThemedText variant="small" style={{ color: theme.danger }}>
            {entry.platform}: {entry.error}
          </ThemedText>
        </View>
      ))}

      {/* Contest list / loading / empty states */}
      {!hasAnySnapshot && anyLoading ? (
        <LoadingState label="Loading contest schedules…" />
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
          <View style={styles.list}>
            {visibleContests.map((contest) => {
              const key = makeContestKey(contest.platform, contest.id);
              const reminder = reminders[key] ?? null;
              const canRemind =
                phaseFilter === 'upcoming' &&
                reminderSettings.enabled &&
                reminderSettings.platforms[contest.platform] &&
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
          </View>
        </View>
      ) : selectedErrors.length > 0 && !hasAnySnapshot ? (
        <EmptyState
          icon={CalendarDays}
          title="Contest source unavailable"
          description="Could not load schedules from the selected source(s). Try refreshing again later."
          actionLabel="Retry"
          onAction={() => void refreshAll(db)}
        />
      ) : (
        <EmptyState
          icon={CalendarDays}
          title={`No ${phaseFilter} contests`}
          description={
            selectedErrors.length > 0
              ? 'One or more sources failed to refresh, so this list may be incomplete.'
              : `No ${phaseFilter} contests match the current filter.`
          }
          actionLabel="Refresh"
          onAction={() => void refreshAll(db)}
        />
      )}

      <ThemedText variant="small" themeColor="textMuted">
        Codeforces uses its official contest.list API. LeetCode and CodeChef contest feeds use
        undocumented public JSON endpoints; availability may vary. Reminders are local device
        notifications only.
      </ThemedText>
    </ScreenContainer>
  );
}

function ContestRow({
  contest,
  phase,
  nowMs,
  reminder,
  canSchedule,
  defaultLeadLabel,
  onToggleReminder,
}: {
  contest: ContestItem;
  phase: ContestPhase;
  nowMs: number;
  reminder: ContestReminder | null;
  canSchedule: boolean;
  defaultLeadLabel: string;
  onToggleReminder: () => void;
}) {
  const theme = useTheme();
  const startMs = Date.parse(contest.startAtUtc);
  const endMs = Date.parse(contest.endAtUtc);
  const canOpen = isSafeContestUrl(contest.platform, contest.url);

  const countdown =
    phase === 'upcoming'
      ? formatCountdown(startMs, nowMs)
      : phase === 'ongoing'
        ? formatCountdown(endMs, nowMs)
        : null;

  return (
    <View
      style={[styles.row, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}
    >
      <Pressable
        disabled={!canOpen}
        onPress={() => {
          if (canOpen && contest.url) {
            void Linking.openURL(contest.url);
          }
        }}
        accessibilityRole={canOpen ? 'link' : 'text'}
        style={({ pressed }) => [styles.rowBody, pressed && canOpen && styles.pressed]}
      >
        <View style={styles.rowHeader}>
          <PlatformBadge platform={contest.platform} size="sm" />
          {countdown ? (
            <ThemedText
              variant="smallBold"
              style={{ color: phase === 'ongoing' ? theme.success : theme.accent }}
            >
              {phase === 'ongoing' ? `Ends in ${countdown}` : `Starts in ${countdown}`}
            </ThemedText>
          ) : null}
        </View>
        <ThemedText variant="heading">{contest.name}</ThemedText>
        <ThemedText variant="small" themeColor="textSecondary">
          {formatLocalStart(contest.startAtUtc)} · {formatDuration(contest.durationSeconds)}
        </ThemedText>
        <View style={styles.rowFooter}>
          <ThemedText variant="small" themeColor="textMuted">
            {contest.source === 'official_api' ? 'Official API' : 'Public JSON (unofficial)'}
          </ThemedText>
          {canOpen ? <ExternalLink size={13} color={theme.textMuted} strokeWidth={2.25} /> : null}
        </View>
      </Pressable>

      {phase === 'upcoming' && (reminder || canSchedule) ? (
        <Pressable
          onPress={onToggleReminder}
          accessibilityLabel={
            reminder
              ? `Cancel reminder for ${contest.name}`
              : `Remind me ${defaultLeadLabel} before ${contest.name}`
          }
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.remindBtn,
            {
              backgroundColor: reminder ? withAlpha(theme.accent, 0.16) : theme.backgroundSelected,
              borderColor: reminder ? theme.accent : theme.border,
            },
            pressed && styles.pressed,
          ]}
        >
          {reminder ? (
            <Bell size={14} color={theme.accent} strokeWidth={2.25} />
          ) : (
            <BellOff size={14} color={theme.textSecondary} strokeWidth={2.25} />
          )}
          <ThemedText
            variant="smallBold"
            style={{ color: reminder ? theme.accent : theme.textSecondary }}
          >
            {reminder ? formatReminderLead(reminder.leadMinutes) : 'Remind'}
          </ThemedText>
        </Pressable>
      ) : null}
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
  statusCard: {
    flexDirection: 'row',
    gap: Spacing.two,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.lg,
    padding: Spacing.three,
  },
  statusCol: {
    flex: 1,
    gap: 2,
    alignItems: 'flex-start',
  },
  reminderCard: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.lg,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  reminderHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  reminderTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  settingsBody: {
    gap: Spacing.two,
    paddingTop: Spacing.one,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  settingText: {
    flex: 1,
    gap: 2,
  },
  filterGroup: {
    gap: Spacing.two,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  chip: {
    paddingVertical: Spacing.one + 2,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  errorBanner: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.sm,
    paddingVertical: Spacing.one + 2,
    paddingHorizontal: Spacing.two,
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
  rowBody: {
    gap: Spacing.half,
  },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  rowFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  remindBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.pill,
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.two + 2,
  },
  disabled: {
    opacity: 0.6,
  },
  pressed: {
    opacity: 0.7,
  },
});
