import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import {
  ArrowRight,
  Bell,
  BellOff,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  RefreshCw,
  Trash2,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  RefreshControl,
  StyleSheet,
  Switch,
  View,
} from 'react-native';

import { CircleButton } from '@/components/circle-button';
import { ListRow } from '@/components/list-row';
import { ScreenContainer } from '@/components/screen-container';
import { SegmentedControl, type SegmentedOption } from '@/components/segmented-control';
import { EmptyState, LoadingState, Notice } from '@/components/states';
import { Card, Divider } from '@/components/surface';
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

function splitCountdownParts(startMs: number, nowMs: number) {
  const diff = Math.max(0, Math.floor((startMs - nowMs) / 1000));
  const days = Math.floor(diff / 86400);
  const hours = Math.floor((diff % 86400) / 3600);
  const mins = Math.floor((diff % 3600) / 60);
  const secs = diff % 60;
  return [
    { value: String(days).padStart(2, '0'), label: 'Days' },
    { value: String(hours).padStart(2, '0'), label: 'Hrs' },
    { value: String(mins).padStart(2, '0'), label: 'Min' },
    { value: String(secs).padStart(2, '0'), label: 'Sec' },
  ];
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
  const [refreshing, setRefreshing] = useState(false);
  const [expandedLeadKey, setExpandedLeadKey] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!hydrated) void hydrate(db);
    if (!remindersHydrated) void hydrateReminders(db);
  }, [db, hydrated, hydrate, remindersHydrated, hydrateReminders]);

  useEffect(() => {
    if (!hydrated) return;
    const expired = !slice.snapshot || isContestCacheExpired(slice.snapshot.fetchedAt);
    if (expired && !slice.loading && !slice.error) {
      void refreshPlatform(db, 'leetcode');
    }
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

  const handlePullRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refreshAll(db);
      setNowMs(Date.now());
    } finally {
      setRefreshing(false);
    }
  }, [db, refreshAll]);

  const scheduledList = useMemo(() => Object.values(reminders), [reminders]);

  const visibleContests = useMemo(() => {
    if (!slice.snapshot) return [];
    const deduped = deduplicateContests(slice.snapshot.contests);
    const inPhase = deduped.filter(
      (item) => classifyContestPhase(item.startAtUtc, item.endAtUtc, nowMs) === phaseFilter,
    );
    return sortContestsForPhase(inPhase, phaseFilter);
  }, [slice.snapshot, phaseFilter, nowMs]);

  const featuredContest = phaseFilter === 'upcoming' ? (visibleContests[0] ?? null) : null;
  const remainingContests = featuredContest ? visibleContests.slice(1) : visibleContests;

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
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void handlePullRefresh()}
          tintColor={theme.muted}
          colors={[theme.accentBlue]}
        />
      }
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
      {/* Compact status + alerts toggle */}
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
                      : theme.muted,
              },
            ]}
          />
          <ThemedText variant="small" themeColor="muted">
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
            <BellOff size={13} color={theme.muted} strokeWidth={1.75} />
          )}
          <ThemedText variant="smallBold" themeColor={reminderSettings.enabled ? 'text' : 'muted'}>
            {reminderSettings.enabled ? `${scheduledList.length}` : 'Alerts'}
          </ThemedText>
          {showSettings ? (
            <ChevronUp size={13} color={theme.muted} strokeWidth={1.75} />
          ) : (
            <ChevronDown size={13} color={theme.muted} strokeWidth={1.75} />
          )}
        </Pressable>
      </View>

      {/* Collapsible Alerts settings + Scheduled reminders summary */}
      {showSettings ? (
        <Card style={styles.settingsCard}>
          <View style={styles.settingRow}>
            <View style={styles.settingText}>
              <ThemedText variant="heading">Contest alerts</ThemedText>
              <ThemedText variant="small" themeColor="muted">
                Local device notifications only
              </ThemedText>
            </View>
            <Switch
              value={reminderSettings.enabled}
              onValueChange={(value) => void updateReminderSettings(db, { enabled: value })}
              accessibilityLabel="Enable contest reminders"
              trackColor={{ false: theme.track, true: withAlpha(theme.accentBlue, 0.55) }}
              ios_backgroundColor={theme.track}
              thumbColor="#FFFFFF"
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
          {scheduledList.length > 0 ? (
            <View style={styles.scheduledWrap}>
              <Divider />
              <ThemedText variant="label" themeColor="muted">
                Armed reminders
              </ThemedText>
              {scheduledList.map((rem) => (
                <View key={rem.contestKey} style={styles.scheduledRow}>
                  <View style={styles.settingText}>
                    <ThemedText variant="smallBold" numberOfLines={1}>
                      {rem.contestName}
                    </ThemedText>
                    <ThemedText variant="eyebrow" themeColor="muted">
                      {formatReminderLead(rem.leadMinutes)} before ·{' '}
                      {formatLocalStart(rem.notifyAtUtc)}
                    </ThemedText>
                  </View>
                  <Pressable
                    onPress={() => void cancelReminder(db, rem.contestKey)}
                    hitSlop={8}
                    accessibilityLabel={`Cancel reminder for ${rem.contestName}`}
                  >
                    <Trash2 size={14} color={theme.muted} strokeWidth={1.75} />
                  </Pressable>
                </View>
              ))}
            </View>
          ) : null}
          {reminderError ? (
            <ThemedText variant="small" themeColor="danger">
              {reminderError}
            </ThemedText>
          ) : null}
        </Card>
      ) : null}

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
        <>
          {/* Featured hero card for the single next upcoming contest */}
          {featuredContest ? (
            <FeaturedContestCard
              contest={featuredContest}
              nowMs={nowMs}
              reminder={
                reminders[makeContestKey(featuredContest.platform, featuredContest.id)] ?? null
              }
              alertsEnabled={reminderSettings.enabled}
              defaultLead={reminderSettings.defaultLeadMinutes}
              onSchedule={(lead) => void scheduleReminder(db, featuredContest, lead)}
              onCancel={() =>
                void cancelReminder(
                  db,
                  makeContestKey(featuredContest.platform, featuredContest.id),
                )
              }
            />
          ) : null}

          {remainingContests.length > 0 ? (
            <Card padded={false}>
              {remainingContests.map((contest, index) => {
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
                    expanded={expandedLeadKey === key}
                    onToggleExpand={() => setExpandedLeadKey((curr) => (curr === key ? null : key))}
                    onSelectLead={(lead) => {
                      void scheduleReminder(db, contest, lead);
                      setExpandedLeadKey(null);
                    }}
                    onCancel={() => {
                      void cancelReminder(db, key);
                      setExpandedLeadKey(null);
                    }}
                  />
                );
              })}
            </Card>
          ) : null}
        </>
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

      <ThemedText variant="small" themeColor="muted">
        LeetCode contest schedules use an undocumented public GraphQL endpoint. Local alerts stay on
        this device.
      </ThemedText>
    </ScreenContainer>
  );
}

function FeaturedContestCard({
  contest,
  nowMs,
  reminder,
  alertsEnabled,
  defaultLead,
  onSchedule,
  onCancel,
}: {
  contest: ContestItem;
  nowMs: number;
  reminder: ContestReminder | null;
  alertsEnabled: boolean;
  defaultLead: ReminderLeadMinutes;
  onSchedule: (lead: ReminderLeadMinutes) => void;
  onCancel: () => void;
}) {
  const theme = useTheme();
  const parts = splitCountdownParts(Date.parse(contest.startAtUtc), nowMs);
  const canOpen = isSafeContestUrl(contest.platform, contest.url);
  const canRemind =
    alertsEnabled && computeReminderTimeUtc(contest.startAtUtc, defaultLead, nowMs) !== null;

  return (
    <Card tone="inverted" style={styles.heroCard}>
      <View style={styles.heroTop}>
        <View style={styles.heroBadge}>
          <View style={[styles.liveDot, { backgroundColor: theme.success }]} />
          <ThemedText variant="label" style={{ color: '#A5E3B9' }}>
            Next contest
          </ThemedText>
        </View>
        <ThemedText variant="small" style={{ color: 'rgba(255,255,255,0.65)' }}>
          {formatDuration(contest.durationSeconds)}
        </ThemedText>
      </View>

      <ThemedText variant="title" style={{ color: '#FFFFFF' }} numberOfLines={2}>
        {contest.name}
      </ThemedText>

      <View style={styles.countdownGrid}>
        {parts.map((part) => (
          <View key={part.label} style={styles.countdownBox}>
            <ThemedText variant="display" style={{ color: '#FFFFFF' }}>
              {part.value}
            </ThemedText>
            <ThemedText variant="eyebrow" style={{ color: 'rgba(255,255,255,0.58)' }}>
              {part.label}
            </ThemedText>
          </View>
        ))}
      </View>

      <View style={styles.heroActions}>
        {canOpen && contest.url ? (
          <Pressable
            onPress={() => void Linking.openURL(contest.url as string)}
            accessibilityRole="link"
            style={({ pressed }) => [
              styles.heroPrimaryBtn,
              { backgroundColor: theme.success },
              pressed && styles.pressed,
            ]}
          >
            <ThemedText variant="smallBold" style={{ color: '#0E1F14' }}>
              Open contest
            </ThemedText>
            <ArrowRight size={14} color="#0E1F14" strokeWidth={2.25} />
          </Pressable>
        ) : null}

        <Pressable
          onPress={() => router.push('/practice')}
          accessibilityRole="button"
          style={({ pressed }) => [styles.heroGhostBtn, pressed && styles.pressed]}
        >
          <ThemedText variant="smallBold" style={{ color: '#FFFFFF' }}>
            Prep drill
          </ThemedText>
        </Pressable>

        {reminder || canRemind ? (
          <CircleButton
            size={38}
            onPress={reminder ? onCancel : () => onSchedule(defaultLead)}
            accessibilityLabel={reminder ? 'Cancel alert' : 'Set alert'}
          >
            {reminder ? (
              <Bell size={16} color={theme.strong} strokeWidth={2} />
            ) : (
              <BellOff size={16} color={theme.strong} strokeWidth={1.75} />
            )}
          </CircleButton>
        ) : null}
      </View>
    </Card>
  );
}

function ContestRow({
  contest,
  phase,
  nowMs,
  divider,
  reminder,
  canSchedule,
  expanded,
  onToggleExpand,
  onSelectLead,
  onCancel,
}: {
  contest: ContestItem;
  phase: ContestPhase;
  nowMs: number;
  divider: boolean;
  reminder: ContestReminder | null;
  canSchedule: boolean;
  expanded: boolean;
  onToggleExpand: () => void;
  onSelectLead: (lead: ReminderLeadMinutes) => void;
  onCancel: () => void;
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
    <View>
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
          <ThemedText variant="small" themeColor="muted" numberOfLines={1}>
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
                onPress={onToggleExpand}
                hitSlop={8}
                accessibilityLabel={
                  reminder
                    ? `Manage reminder for ${contest.name}`
                    : `Set reminder for ${contest.name}`
                }
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.bellBtn,
                  reminder && { backgroundColor: theme.track },
                  pressed && styles.pressed,
                ]}
              >
                {reminder ? (
                  <Bell size={14} color={theme.text} strokeWidth={2} />
                ) : (
                  <BellOff size={14} color={theme.muted} strokeWidth={1.75} />
                )}
              </Pressable>
            ) : url ? (
              <ExternalLink size={14} color={theme.muted} strokeWidth={1.75} />
            ) : null}
          </View>
        }
      />
      {expanded && showReminder ? (
        <View style={[styles.leadPicker, { borderTopColor: theme.track }]}>
          {REMINDER_LEAD_OPTIONS.map((opt) => {
            const active = reminder?.leadMinutes === opt.minutes;
            return (
              <Pressable
                key={opt.minutes}
                onPress={() => onSelectLead(opt.minutes)}
                style={[
                  styles.leadChip,
                  { backgroundColor: active ? theme.primaryBg : theme.track },
                ]}
              >
                <ThemedText
                  variant="label"
                  style={{ color: active ? theme.primaryText : theme.muted }}
                >
                  {opt.label.replace(' before', '')}
                </ThemedText>
              </Pressable>
            );
          })}
          {reminder ? (
            <Pressable
              onPress={onCancel}
              style={[styles.leadChip, { backgroundColor: withAlpha(theme.danger, 0.14) }]}
            >
              <ThemedText variant="label" style={{ color: theme.danger }}>
                Off
              </ThemedText>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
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
  scheduledWrap: {
    gap: 10,
  },
  scheduledRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  heroCard: {
    gap: 14,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  countdownGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  countdownBox: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: Radius.md,
    backgroundColor: 'rgba(255,255,255,0.08)',
    gap: 2,
  },
  heroActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  heroPrimaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: Radius.pill,
    paddingVertical: 11,
    paddingHorizontal: 14,
  },
  heroGhostBtn: {
    borderRadius: Radius.pill,
    paddingVertical: 11,
    paddingHorizontal: 14,
    backgroundColor: 'rgba(255,255,255,0.12)',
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
  leadPicker: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderTopWidth: 1,
  },
  leadChip: {
    borderRadius: Radius.pill,
    paddingVertical: 5,
    paddingHorizontal: 11,
  },
  pressed: {
    opacity: 0.6,
  },
});
