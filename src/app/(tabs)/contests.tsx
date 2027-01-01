import { File, Paths } from 'expo-file-system';
import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useSQLiteContext } from 'expo-sqlite';
import {
  ArrowRight,
  Bell,
  BellOff,
  CalendarDays,
  CalendarPlus,
  Check,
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
import Svg, { Circle, Polyline } from 'react-native-svg';

import { CircleButton } from '@/components/circle-button';
import { ListRow } from '@/components/list-row';
import { ScreenContainer } from '@/components/screen-container';
import { SegmentedControl, type SegmentedOption } from '@/components/segmented-control';
import { EmptyState, LoadingState, Notice } from '@/components/states';
import { Card, Divider } from '@/components/surface';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, withAlpha } from '@/constants/theme';
import { loadPreflightState, PREFLIGHT_ITEMS, togglePreflightItem } from '@/db/preflight';
import { addUpsolveItem } from '@/db/upsolve';
import { useTheme } from '@/hooks/use-theme';
import { useAuthStore } from '@/store/auth';
import { useLeetCodeStore } from '@/store/leetcode';
import { hapticSuccess, hapticTick } from '@/utils/haptics';
import { isContestCacheExpired } from '@/platforms/contests/cache';
import { buildContestsIcs } from '@/platforms/contests/ics';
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
import type { LeetCodeContestHistoryEntry } from '@/platforms/leetcode/types';
import { useContestsStore } from '@/store/contests';
import { useRemindersStore } from '@/store/reminders';
import { useReviewStore } from '@/store/review';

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
  const lcSnapshot = useLeetCodeStore((state) => state.snapshot);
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
  const userId = useAuthStore((s) => s.user?.id ?? 'guest');
  const [postMortemAdded, setPostMortemAdded] = useState<string | null>(null);
  const [calendarNotice, setCalendarNotice] = useState<string | null>(null);

  // Tick fast only while a countdown can actually be on screen (upcoming/live
  // contest exists); otherwise a slow tick is enough for phase classification.
  const hasVisibleCountdown = useMemo(() => {
    const snapshot = slice.snapshot;
    if (!snapshot) return false;
    return deduplicateContests(snapshot.contests).some((item) => Date.parse(item.endAtUtc) > nowMs);
  }, [slice.snapshot, nowMs]);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), hasVisibleCountdown ? 1_000 : 60_000);
    return () => clearInterval(timer);
  }, [hasVisibleCountdown]);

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

  const handleExportCalendar = async () => {
    if (!slice.snapshot) return;
    setCalendarNotice(null);
    try {
      hapticTick();
      const upcoming = deduplicateContests(slice.snapshot.contests)
        .filter((item) => Date.parse(item.endAtUtc) > nowMs)
        .sort((a, b) => Date.parse(a.startAtUtc) - Date.parse(b.startAtUtc));
      const ics = buildContestsIcs(upcoming, { nowMs, calendarName: 'CodeClimb Contests' });
      const file = new File(Paths.cache, 'codeclimb-contests.ics');
      await file.write(ics);
      if (!(await Sharing.isAvailableAsync())) {
        setCalendarNotice('Calendar sharing is not available on this device.');
        return;
      }
      await Sharing.shareAsync(file.uri, {
        mimeType: 'text/calendar',
        UTI: 'public.icalendar',
        dialogTitle: 'Export contest calendar',
      });
    } catch {
      setCalendarNotice('Could not create the calendar file. Try again.');
    }
  };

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
  const latestPastContest = useMemo(() => {
    if (!slice.snapshot) return null;
    const past = deduplicateContests(slice.snapshot.contests).filter(
      (item) => classifyContestPhase(item.startAtUtc, item.endAtUtc, nowMs) === 'past',
    );
    return sortContestsForPhase(past, 'past')[0] ?? null;
  }, [slice.snapshot, nowMs]);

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

      <ContestRatingCard history={lcSnapshot?.contestHistory ?? []} />

      <Card padded={false}>
        <Pressable
          onPress={() => void handleExportCalendar()}
          disabled={!slice.snapshot}
          accessibilityRole="button"
          accessibilityLabel="Export upcoming contests as a calendar file"
          style={({ pressed }) => [
            styles.exportRow,
            pressed && styles.pressed,
            !slice.snapshot && { opacity: 0.5 },
          ]}
        >
          <CalendarPlus size={16} color={theme.strong} strokeWidth={1.8} />
          <View style={styles.settingText}>
            <ThemedText variant="smallBold">Export calendar (.ics)</ThemedText>
            <ThemedText variant="eyebrow" themeColor="muted">
              Upcoming LeetCode contests · import into any calendar app
            </ThemedText>
          </View>
        </Pressable>
        {calendarNotice ? (
          <ThemedText variant="small" themeColor="muted" style={styles.exportNotice}>
            {calendarNotice}
          </ThemedText>
        ) : null}
      </Card>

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
              userId={userId}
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

      {phaseFilter === 'past' && latestPastContest ? (
        <Card style={styles.postMortemCard}>
          <ThemedText variant="heading">Post-mortem</ThemedText>
          <ThemedText variant="small" themeColor="muted">
            Log the hardest problem from {latestPastContest.name} directly into your SM-2 upsolve
            queue.
          </ThemedText>
          <Pressable
            onPress={() => {
              hapticSuccess();
              void addUpsolveItem(db, userId, {
                title: `${latestPastContest.name} Upsolve`,
                difficulty: 'medium',
                note: 'Contest post-mortem',
                dueInDays: 1,
              }).then(() => {
                setPostMortemAdded(latestPastContest.id);
                void useReviewStore.getState().load(db, userId);
              });
            }}
            style={[styles.postMortemBtn, { backgroundColor: theme.primaryBg }]}
          >
            <ThemedText variant="smallBold" style={{ color: theme.primaryText }}>
              {postMortemAdded === latestPastContest.id
                ? 'Queued for SM-2 tomorrow ✓'
                : '+ Queue contest upsolve'}
            </ThemedText>
          </Pressable>
        </Card>
      ) : null}

      <ThemedText variant="small" themeColor="muted">
        LeetCode contest schedules use an undocumented public GraphQL endpoint. Local alerts stay on
        this device.
      </ThemedText>
    </ScreenContainer>
  );
}

function ContestRatingCard({ history }: { history: LeetCodeContestHistoryEntry[] }) {
  const theme = useTheme();
  const entries = history ?? [];
  if (entries.length === 0) return null;

  const latest = entries[entries.length - 1];
  const previous = entries.length > 1 ? entries[entries.length - 2] : null;
  const delta = previous ? latest.rating - previous.rating : null;

  const width = 300;
  const height = 84;
  const pad = 8;
  const ratings = entries.map((entry) => entry.rating);
  const min = Math.min(...ratings);
  const max = Math.max(...ratings);
  const span = Math.max(1, max - min);
  const points = entries
    .map((entry, index) => {
      const x =
        entries.length === 1 ? width / 2 : pad + (index / (entries.length - 1)) * (width - pad * 2);
      const y = height - pad - ((entry.rating - min) / span) * (height - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const lastPoint = points.split(' ')[points.split(' ').length - 1]?.split(',').map(Number) ?? [];

  return (
    <Card style={styles.ratingCard}>
      <View style={styles.ratingHeader}>
        <View style={styles.settingText}>
          <ThemedText variant="smallBold">Contest rating</ThemedText>
          <ThemedText variant="eyebrow" themeColor="muted">
            {entries.length} attended contest{entries.length === 1 ? '' : 's'} · {latest.title}
          </ThemedText>
        </View>
        <View style={styles.ratingValueCol}>
          <ThemedText variant="heading">{latest.rating}</ThemedText>
          {delta !== null ? (
            <ThemedText
              variant="eyebrow"
              style={{ color: delta > 0 ? theme.success : delta < 0 ? theme.danger : theme.muted }}
            >
              {delta >= 0 ? '+' : ''}
              {delta} last
            </ThemedText>
          ) : null}
        </View>
      </View>
      <Svg
        width="100%"
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
      >
        {entries.length > 1 ? (
          <Polyline
            points={points}
            fill="none"
            stroke={theme.accentBlue}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ) : null}
        {lastPoint.length === 2 ? (
          <Circle cx={lastPoint[0]} cy={lastPoint[1]} r={3.5} fill={theme.accentBlue} />
        ) : null}
      </Svg>
      <View style={styles.ratingRecentRow}>
        {entries.slice(-3).map((entry) => (
          <View key={entry.contestSlug} style={styles.ratingRecentItem}>
            <ThemedText variant="eyebrow" themeColor="muted" numberOfLines={1}>
              {entry.title}
            </ThemedText>
            <ThemedText variant="smallBold">{entry.rating}</ThemedText>
          </View>
        ))}
      </View>
    </Card>
  );
}

function FeaturedContestCard({
  contest,
  userId,
  nowMs,
  reminder,
  alertsEnabled,
  defaultLead,
  onSchedule,
  onCancel,
}: {
  contest: ContestItem;
  userId: string;
  nowMs: number;
  reminder: ContestReminder | null;
  alertsEnabled: boolean;
  defaultLead: ReminderLeadMinutes;
  onSchedule: (lead: ReminderLeadMinutes) => void;
  onCancel: () => void;
}) {
  const db = useSQLiteContext();
  const theme = useTheme();
  const startMs = Date.parse(contest.startAtUtc);
  const endMs = Date.parse(contest.endAtUtc);
  const remainingMs = startMs - nowMs;
  const parts = splitCountdownParts(startMs, nowMs);
  const canOpen = isSafeContestUrl(contest.platform, contest.url);
  const canRemind =
    alertsEnabled && computeReminderTimeUtc(contest.startAtUtc, defaultLead, nowMs) !== null;

  // Ambient countdown glow shift: silver -> warm amber (<24h) -> vivid amber (<1h) -> emerald (Live)
  const isLive = nowMs >= startMs && nowMs < endMs;
  const glowColor = isLive
    ? theme.success
    : remainingMs < 3_600_000
      ? '#F59E0B'
      : remainingMs < 86_400_000
        ? theme.warning
        : '#A5E3B9';
  const statusLabel = isLive
    ? 'Live now'
    : remainingMs < 3_600_000
      ? 'Starting soon'
      : remainingMs < 86_400_000
        ? 'Today'
        : 'Next contest';

  const [preflightOpen, setPreflightOpen] = useState(false);
  const [checkedKeys, setCheckedKeys] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    let cancelled = false;
    void loadPreflightState(db, userId, contest.id)
      .then((set) => {
        if (!cancelled) setCheckedKeys(set);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [db, userId, contest.id]);

  const handleTogglePreflight = async (itemKey: string) => {
    const next = !checkedKeys.has(itemKey);
    if (next) hapticSuccess();
    else hapticTick();
    setCheckedKeys((prev) => {
      const copy = new Set(prev);
      if (next) copy.add(itemKey);
      else copy.delete(itemKey);
      return copy;
    });
    await togglePreflightItem(db, userId, contest.id, itemKey, next);
  };

  return (
    <Card
      tone="inverted"
      style={[
        styles.heroCard,
        { borderWidth: 1, borderColor: withAlpha(glowColor, isLive ? 0.55 : 0.28) },
      ]}
    >
      <View style={styles.heroTop}>
        <View style={styles.heroBadge}>
          <View style={[styles.liveDot, { backgroundColor: glowColor }]} />
          <ThemedText variant="label" style={{ color: glowColor }}>
            {statusLabel}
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
              { backgroundColor: glowColor },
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
          onPress={() =>
            router.push({
              pathname: '/focus',
              params: { title: `${contest.name} Warm-up`, minutes: '25' },
            })
          }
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

      {/* Contest Pre-Flight Ritual checklist */}
      <Pressable
        onPress={() => {
          hapticTick();
          setPreflightOpen((prev) => !prev);
        }}
        accessibilityRole="button"
        style={styles.preflightToggle}
      >
        <ThemedText variant="label" style={{ color: 'rgba(255,255,255,0.72)' }}>
          Pre-flight ritual · {checkedKeys.size}/{PREFLIGHT_ITEMS.length}
        </ThemedText>
        {preflightOpen ? (
          <ChevronUp size={14} color="rgba(255,255,255,0.65)" />
        ) : (
          <ChevronDown size={14} color="rgba(255,255,255,0.65)" />
        )}
      </Pressable>
      {preflightOpen ? (
        <View style={styles.preflightList}>
          {PREFLIGHT_ITEMS.map((item) => {
            const done = checkedKeys.has(item.key);
            return (
              <Pressable
                key={item.key}
                onPress={() => void handleTogglePreflight(item.key)}
                style={styles.preflightItem}
              >
                <View
                  style={[
                    styles.preflightCheck,
                    done
                      ? { backgroundColor: glowColor, borderColor: glowColor }
                      : { borderColor: 'rgba(255,255,255,0.35)' },
                  ]}
                >
                  {done ? <Check size={10} color="#0E1F14" strokeWidth={2.5} /> : null}
                </View>
                <ThemedText
                  variant="small"
                  style={{
                    color: done ? 'rgba(255,255,255,0.48)' : 'rgba(255,255,255,0.88)',
                    textDecorationLine: done ? 'line-through' : 'none',
                  }}
                >
                  {item.label}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
      ) : null}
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
  preflightToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.10)',
  },
  preflightList: {
    gap: 8,
    paddingTop: 4,
  },
  preflightItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  preflightCheck: {
    width: 16,
    height: 16,
    borderRadius: 5,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ratingCard: {
    gap: 10,
  },
  ratingHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  ratingValueCol: {
    alignItems: 'flex-end',
  },
  ratingRecentRow: {
    flexDirection: 'row',
    gap: 8,
  },
  ratingRecentItem: {
    flex: 1,
    gap: 2,
  },
  exportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  exportNotice: {
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  postMortemCard: {
    gap: 10,
  },
  postMortemBtn: {
    paddingVertical: 10,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
