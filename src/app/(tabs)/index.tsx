import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import {
  ArrowRight,
  Bell,
  BellOff,
  Check,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  NotebookPen,
  Plus,
  RefreshCw,
  RotateCcw,
  Shield,
  Timer,
  Trash2,
  User,
  X,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  RefreshControl,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { computeLeetCodeProgress, toLocalDateKey } from '@/analytics/engine';
import { loadProgressSnapshots, type ProgressSnapshotRecord } from '@/analytics/snapshots';
import { ActivityHeatmap } from '@/components/activity-heatmap';
import { CircleButton } from '@/components/circle-button';
import { FocusDonut } from '@/components/focus-donut';
import { ListRow } from '@/components/list-row';
import { PlatformBadge } from '@/components/platform-badge';
import { ProgressBar } from '@/components/progress-bar';
import { RollingNumber } from '@/components/rolling-number';
import { ScreenContainer } from '@/components/screen-container';
import { SectionHeader } from '@/components/section-header';
import { Skeleton } from '@/components/skeleton';
import { Card, Divider } from '@/components/surface';
import { SwipeRow } from '@/components/swipe-row';
import { ThemedText } from '@/components/themed-text';
import { Fonts, Radius, Spacing } from '@/constants/theme';
import {
  addChecklistTask,
  deleteChecklistTask,
  loadChecklistForDate,
  toggleChecklistTask,
  type ChecklistItem,
} from '@/db/checklist';
import { useTheme } from '@/hooks/use-theme';
import { useDailyRecommendations } from '@/hooks/use-daily-recommendations';
import { loadUpsolveItems } from '@/db/upsolve';
import { classifyContestPhase, formatCountdown } from '@/platforms/contests/normalize';
import { computeReminderTimeUtc, makeContestKey } from '@/platforms/contests/reminders';
import { syncSmartDailyReminder } from '@/platforms/contests/smart-reminders';
import {
  dueCountForNextReminder,
  syncDueReviewReminder,
} from '@/platforms/reviews/review-reminders';
import { buildLeetCodeHomeSummary, buildLeetCodeProblemUrl } from '@/platforms/summary';
import { pickRevisionCandidate } from '@/recommendations/engine';
import { useAuthStore } from '@/store/auth';
import { useContestsStore } from '@/store/contests';
import { useDataStore } from '@/store/data';
import { useLeetCodeStore } from '@/store/leetcode';
import { useRemindersStore } from '@/store/reminders';
import { useSettingsStore } from '@/store/settings';
import { hapticImpact, hapticSuccess, hapticTick } from '@/utils/haptics';
import { evaluateStreakProtection } from '@/utils/streak';

const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const QUICK_TASK_SUGGESTIONS = ['Solve 1 Medium', 'Review yesterday’s solution', 'Timed 30m drill'];

function formatMonthYear(date: Date): string {
  return date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

function formatShortTime(iso: string | null): string {
  if (!iso) return 'Never';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatRelativeSync(
  iso: string | null,
  fromCache: boolean,
  hasError: boolean,
  linked: boolean,
  nowMs: number,
): string {
  if (!linked) return 'Not linked';
  if (hasError && !iso) return 'Sync failed';
  if (!iso) return 'Pending first sync';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return fromCache ? 'Cached' : 'Synced';
  const diffMin = Math.max(0, Math.floor((nowMs - ms) / 60_000));
  const age =
    diffMin < 1
      ? 'just now'
      : diffMin < 60
        ? `${diffMin}m ago`
        : diffMin < 1440
          ? `${Math.floor(diffMin / 60)}h ago`
          : `${Math.floor(diffMin / 1440)}d ago`;
  if (hasError) return `Cached · ${age}`;
  return fromCache ? `Cached · ${age}` : `Synced ${age}`;
}

function formatLocalStartShort(utcIso: string): string {
  const date = new Date(utcIso);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';
  return date.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function HomeScreen() {
  const db = useSQLiteContext();
  const theme = useTheme();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const now = useMemo(() => new Date(nowMs), [nowMs]);
  const todayKey = useMemo(() => toLocalDateKey(nowMs), [nowMs]);
  const [selectedDayKey, setSelectedDayKey] = useState<string>(() => toLocalDateKey(Date.now()));
  const [refreshing, setRefreshing] = useState(false);

  const authUser = useAuthStore((state) => state.user);
  const accounts = useDataStore((state) => state.accounts);
  const dailyGoal = useSettingsStore((state) => state.settings.dailyGoal);
  const restDay = useSettingsStore((state) => state.settings.restDay);
  const smartReminderEnabled = useSettingsStore((state) => state.settings.smartReminderEnabled);

  const lcSnapshot = useLeetCodeStore((state) => state.snapshot);
  const lcFromCache = useLeetCodeStore((state) => state.fromCache);
  const lcSyncing = useLeetCodeStore((state) => state.syncing);
  const lcError = useLeetCodeStore((state) => state.error);
  const syncLeetCode = useLeetCodeStore((state) => state.sync);

  const lcContestSlice = useContestsStore((state) => state.platforms.leetcode);
  const refreshContests = useContestsStore((state) => state.refreshAll);

  const reminderSettings = useRemindersStore((state) => state.settings);
  const reminders = useRemindersStore((state) => state.reminders);
  const scheduleReminder = useRemindersStore((state) => state.scheduleReminder);
  const cancelReminder = useRemindersStore((state) => state.cancelReminder);

  const [snapshots, setSnapshots] = useState<ProgressSnapshotRecord[]>([]);

  // Tick every second only when an upcoming contest needs a live countdown.
  const upcomingContests = useMemo(() => {
    const snap = lcContestSlice.snapshot;
    if (!snap) return [];
    return snap.contests.filter(
      (item) => classifyContestPhase(item.startAtUtc, item.endAtUtc, nowMs) === 'upcoming',
    );
  }, [lcContestSlice.snapshot, nowMs]);

  const nextContest = useMemo(
    () =>
      [...upcomingContests].sort(
        (a, b) => Date.parse(a.startAtUtc) - Date.parse(b.startAtUtc),
      )[0] ?? null,
    [upcomingContests],
  );

  useEffect(() => {
    if (!nextContest) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, [nextContest]);

  // Load daily progress snapshots for real weekly deltas.
  useEffect(() => {
    if (!authUser) return;
    let cancelled = false;
    void loadProgressSnapshots(db, authUser.id, 'leetcode')
      .then((rows) => {
        if (!cancelled) setSnapshots(rows);
      })
      .catch(() => {
        if (!cancelled) setSnapshots([]);
      });
    return () => {
      cancelled = true;
    };
  }, [db, authUser, lcSnapshot]);

  const summary = useMemo(
    () =>
      buildLeetCodeHomeSummary({
        accounts,
        leetcode: { snapshot: lcSnapshot, fromCache: lcFromCache, error: lcError },
      }),
    [accounts, lcSnapshot, lcFromCache, lcError],
  );

  const { daily, dismissedIds, dismiss } = useDailyRecommendations(nowMs);

  const progress = useMemo(
    () => computeLeetCodeProgress({ leetcode: lcSnapshot, nowMs }),
    [lcSnapshot, nowMs],
  );

  // Real weekly delta computed strictly from recorded SQLite snapshots.
  const weeklyDeltas = useMemo(() => {
    if (!authUser || snapshots.length < 2 || !summary.linked) {
      return { solvedDelta: null as number | null, ratingDelta: null as number | null };
    }
    const cutoffKey = toLocalDateKey(nowMs - 7 * 86_400_000);
    const baseline =
      [...snapshots].reverse().find((s) => s.snapshotDate <= cutoffKey) ?? snapshots[0];
    if (!baseline || baseline.snapshotDate === todayKey) {
      return { solvedDelta: null, ratingDelta: null };
    }
    const solvedDelta =
      summary.solvedTotal !== null && baseline.payload.totalSolved !== null
        ? summary.solvedTotal - baseline.payload.totalSolved
        : null;
    const ratingDelta =
      summary.contestRating !== null && baseline.payload.rating !== null
        ? summary.contestRating - baseline.payload.rating
        : null;
    return { solvedDelta, ratingDelta };
  }, [
    authUser,
    snapshots,
    summary.linked,
    summary.solvedTotal,
    summary.contestRating,
    nowMs,
    todayKey,
  ]);

  // 7-day Monday-start week strip with live activity dots.
  const activityByDate = useMemo(() => {
    const map = new Map<string, number>();
    for (const point of progress.activity.dailySeries) {
      map.set(point.dateKey, point.uniqueSolved);
    }
    return map;
  }, [progress.activity.dailySeries]);

  const activeDateKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const point of progress.activity.dailySeries) {
      if (point.uniqueSolved > 0) keys.add(point.dateKey);
    }
    return keys;
  }, [progress.activity.dailySeries]);

  const streakProtection = useMemo(
    () => evaluateStreakProtection(activeDateKeys, restDay, 14, nowMs),
    [activeDateKeys, restDay, nowMs],
  );

  const weekDays = useMemo(() => {
    const dayOfWeek = (now.getDay() + 6) % 7;
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayOfWeek);
    return DAY_LABELS.map((label, i) => {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const dateKey = toLocalDateKey(d.getTime());
      return {
        label,
        day: d.getDate(),
        dateKey,
        isToday: i === dayOfWeek,
        solved: activityByDate.get(dateKey) ?? 0,
        isProtected: streakProtection.protectedDates.has(dateKey),
        isRest: streakProtection.restDates.has(dateKey),
      };
    });
  }, [now, activityByDate, streakProtection]);

  const selectedDay = weekDays.find((d) => d.dateKey === selectedDayKey) ?? weekDays[0];

  const solvedToday = daily.solvedTodayCount;
  const goalMet = solvedToday !== null && solvedToday >= dailyGoal;
  const activity = progress.activity;
  const nextRecommendation = daily.recommendations[0] ?? null;

  // Keep local smart daily nudge synced with today's goal completion.
  useEffect(() => {
    void syncSmartDailyReminder({
      enabled: smartReminderEnabled,
      goalMetToday: goalMet,
      dailyGoal,
    });
  }, [smartReminderEnabled, goalMet, dailyGoal]);

  // Remind when SM-2 reviews are due today.
  useEffect(() => {
    if (!authUser) return;
    let cancelled = false;
    const run = async () => {
      try {
        const items = await loadUpsolveItems(db, authUser.id);
        if (cancelled) return;
        // Count what will be due at the next morning fire, not merely now.
        const due = dueCountForNextReminder(items);
        await syncDueReviewReminder({ dueCount: due, enabled: smartReminderEnabled });
      } catch {
        // Reminder scheduling is best-effort.
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [db, authUser, todayKey, smartReminderEnabled]);

  // Pinned revision nudge: the SAME pick, rule (≥7 days) and id the daily
  // engine uses, so a dismissal here and in Today stay in sync.
  const revisionCandidate = useMemo(
    () => (lcSnapshot ? pickRevisionCandidate(lcSnapshot.recentAccepted, nowMs) : null),
    [lcSnapshot, nowMs],
  );
  const revisionId = revisionCandidate ? `lc-rev-${revisionCandidate.titleSlug}` : null;
  const revisionDismissed = revisionId !== null && dismissedIds.includes(revisionId);

  const handleSync = useCallback(async () => {
    setNowMs(Date.now());
    if (!authUser || !summary.username) return;
    await syncLeetCode(db, authUser.id, summary.username);
  }, [authUser, db, summary.username, syncLeetCode]);

  const handlePullRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        authUser && summary.username
          ? syncLeetCode(db, authUser.id, summary.username)
          : Promise.resolve(),
        refreshContests(db),
      ]);
      setNowMs(Date.now());
    } finally {
      setRefreshing(false);
    }
  }, [authUser, db, refreshContests, summary.username, syncLeetCode]);

  const showSkeleton = lcSyncing && !lcSnapshot && summary.linked;

  const donutSegments =
    summary.linked && summary.solvedTotal !== null && summary.solvedTotal > 0
      ? [
          { label: 'Easy', value: summary.solvedEasy ?? 0, color: theme.easy },
          { label: 'Medium', value: summary.solvedMedium ?? 0, color: theme.medium },
          { label: 'Hard', value: summary.solvedHard ?? 0, color: theme.hard },
        ]
      : null;

  const nextContestKey = nextContest ? makeContestKey(nextContest.platform, nextContest.id) : null;
  const nextContestReminder = nextContestKey ? (reminders[nextContestKey] ?? null) : null;
  const nextContestCountdown = nextContest
    ? formatCountdown(Date.parse(nextContest.startAtUtc), nowMs)
    : null;
  const canRemindNextContest =
    nextContest !== null &&
    reminderSettings.enabled &&
    computeReminderTimeUtc(nextContest.startAtUtc, reminderSettings.defaultLeadMinutes, nowMs) !==
      null;

  return (
    <ScreenContainer
      tabBarSpace
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void handlePullRefresh()}
          tintColor={theme.muted}
          colors={[theme.accentBlue]}
        />
      }
      header={
        <View style={styles.header}>
          <View style={styles.headerTitleCol}>
            <ThemedText variant="hero">Today</ThemedText>
            <ThemedText variant="small" themeColor="muted">
              {formatRelativeSync(
                summary.lastUpdatedAt,
                lcFromCache,
                Boolean(lcError),
                summary.linked,
                nowMs,
              )}
            </ThemedText>
          </View>
          <View style={styles.headerActions}>
            <CircleButton
              size={40}
              onPress={() => {
                hapticImpact();
                router.push({
                  pathname: '/focus',
                  params: nextRecommendation ? { title: nextRecommendation.title } : undefined,
                });
              }}
              accessibilityLabel="Start Focus Mode"
            >
              <Timer size={17} color={theme.strong} strokeWidth={1.75} />
            </CircleButton>
            {summary.linked ? (
              <CircleButton
                size={40}
                onPress={() => {
                  hapticTick();
                  void handleSync();
                }}
                disabled={lcSyncing}
                accessibilityLabel="Sync LeetCode data"
              >
                {lcSyncing ? (
                  <ActivityIndicator size="small" color={theme.strong} />
                ) : (
                  <RefreshCw size={17} color={theme.strong} strokeWidth={1.75} />
                )}
              </CircleButton>
            ) : null}
            <CircleButton
              size={40}
              onPress={() => router.push('/accounts')}
              accessibilityLabel={summary.linked ? 'Manage LeetCode account' : 'Link LeetCode'}
            >
              <User size={17} color={theme.strong} strokeWidth={1.75} />
            </CircleButton>
          </View>
        </View>
      }
    >
      {/* ── Interactive 7-day calendar strip with activity dots ───────── */}
      <View style={styles.weekBlock}>
        <View style={styles.weekHeader}>
          <ThemedText variant="heading">{formatMonthYear(now)}</ThemedText>
          {selectedDay && activity.hasSubmissionData ? (
            <ThemedText variant="small" themeColor="muted">
              {selectedDay.label} {selectedDay.day} ·{' '}
              {selectedDay.solved > 0 ? `${selectedDay.solved} solved` : 'No accepts'}
            </ThemedText>
          ) : null}
        </View>
        <View style={styles.weekStrip}>
          {weekDays.map((item) => {
            const selected = item.dateKey === selectedDayKey;
            return (
              <Pressable
                key={item.dateKey}
                onPress={() => {
                  hapticTick();
                  setSelectedDayKey(item.dateKey);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={`${item.label} ${item.day}${item.solved > 0 ? `, ${item.solved} solved` : ''}`}
                style={({ pressed }) => [
                  styles.dayCol,
                  (selected || item.isToday) && {
                    backgroundColor: selected ? theme.backgroundElement : 'transparent',
                    borderRadius: Radius.md,
                  },
                  pressed && styles.pressed,
                ]}
              >
                <ThemedText
                  variant="eyebrow"
                  style={{ color: item.isToday ? theme.accentBlue : theme.muted }}
                >
                  {item.label}
                </ThemedText>
                <ThemedText
                  variant="smallBold"
                  style={{ color: item.isToday ? theme.accentBlue : theme.text }}
                >
                  {item.day}
                </ThemedText>
                <View
                  style={[
                    styles.activityDot,
                    item.solved > 0
                      ? { backgroundColor: theme.success }
                      : item.isProtected
                        ? {
                            backgroundColor: 'transparent',
                            borderWidth: 1.5,
                            borderColor: item.isRest ? theme.muted : theme.accentBlue,
                            width: 6,
                            height: 6,
                            borderRadius: 3,
                          }
                        : { backgroundColor: 'transparent' },
                  ]}
                />
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* ── Daily goal + Streak / Week / Rating (with Skeleton & deltas) ── */}
      <Card>
        {showSkeleton ? (
          <View style={styles.skeletonWrap}>
            <Skeleton width="55%" height={18} />
            <Skeleton width="100%" height={6} radius={99} />
            <View style={styles.tileRow}>
              <Skeleton width="24%" height={34} />
              <Skeleton width="24%" height={34} />
              <Skeleton width="24%" height={34} />
            </View>
          </View>
        ) : (
          <>
            <View style={styles.goalHeader}>
              <View style={styles.goalTitleRow}>
                <ThemedText variant="subtitle">
                  {solvedToday !== null
                    ? `${solvedToday} / ${dailyGoal} solved today`
                    : `Goal · ${dailyGoal}/day`}
                </ThemedText>
                {goalMet ? (
                  <View style={styles.goalMetBadge}>
                    <CheckCircle2 size={14} color={theme.success} strokeWidth={2} />
                    <ThemedText variant="smallBold" style={{ color: theme.success }}>
                      Goal met
                    </ThemedText>
                  </View>
                ) : null}
              </View>
              <ThemedText variant="small" themeColor="muted">
                {summary.linked ? `@${summary.username}` : 'Not linked'}
              </ThemedText>
            </View>

            <View style={styles.goalBar}>
              <ProgressBar
                value={solvedToday ?? 0}
                max={Math.max(dailyGoal, 1)}
                height={5}
                color={goalMet ? theme.success : undefined}
              />
            </View>

            <View style={[styles.tileRow, { borderTopColor: theme.track }]}>
              <View style={styles.statTile}>
                {activity.hasSubmissionData ? (
                  <RollingNumber
                    value={Math.max(
                      activity.currentStreakDays ?? 0,
                      streakProtection.protectedStreak,
                    )}
                    suffix="d"
                    variant="metric"
                  />
                ) : (
                  <ThemedText variant="metric">—</ThemedText>
                )}
                <View style={styles.streakLabelRow}>
                  <ThemedText variant="eyebrow" themeColor="muted">
                    Streak
                  </ThemedText>
                  {streakProtection.availableFreezes > 0 ? (
                    <View style={styles.freezePill}>
                      <Shield size={9} color={theme.accentBlue} strokeWidth={2.2} />
                      <ThemedText
                        variant="eyebrow"
                        style={{ color: theme.accentBlue, fontSize: 9 }}
                      >
                        {streakProtection.availableFreezes}
                      </ThemedText>
                    </View>
                  ) : null}
                </View>
              </View>
              <View style={[styles.statDivider, { backgroundColor: theme.track }]} />
              <View style={styles.statTile}>
                {activity.hasSubmissionData ? (
                  <RollingNumber value={activity.weeklyUniqueSolved ?? 0} variant="metric" />
                ) : (
                  <ThemedText variant="metric">—</ThemedText>
                )}
                <ThemedText
                  variant="eyebrow"
                  style={{
                    color:
                      weeklyDeltas.solvedDelta !== null && weeklyDeltas.solvedDelta > 0
                        ? theme.success
                        : theme.muted,
                  }}
                >
                  {weeklyDeltas.solvedDelta !== null
                    ? `${weeklyDeltas.solvedDelta >= 0 ? '+' : ''}${weeklyDeltas.solvedDelta} vs 7d`
                    : 'This week'}
                </ThemedText>
              </View>
              <View style={[styles.statDivider, { backgroundColor: theme.track }]} />
              <View style={styles.statTile}>
                {summary.contestRating !== null ? (
                  <RollingNumber value={summary.contestRating} variant="metric" />
                ) : (
                  <ThemedText variant="metric">—</ThemedText>
                )}
                <ThemedText
                  variant="eyebrow"
                  style={{
                    color:
                      weeklyDeltas.ratingDelta !== null && weeklyDeltas.ratingDelta > 0
                        ? theme.success
                        : weeklyDeltas.ratingDelta !== null && weeklyDeltas.ratingDelta < 0
                          ? theme.danger
                          : theme.muted,
                  }}
                >
                  {weeklyDeltas.ratingDelta !== null
                    ? `${weeklyDeltas.ratingDelta >= 0 ? '+' : ''}${weeklyDeltas.ratingDelta} vs 7d`
                    : 'Rating'}
                </ThemedText>
              </View>
            </View>
          </>
        )}
      </Card>

      {/* ── Focus distribution donut ──────────────────────────────────── */}
      {donutSegments ? (
        <View style={styles.section}>
          <SectionHeader
            title="Focus distribution"
            trailing={
              <Pressable onPress={() => router.push('/progress')} accessibilityRole="link">
                <ThemedText variant="smallBold" themeColor="muted">
                  See all
                </ThemedText>
              </Pressable>
            }
          />
          <Card>
            <FocusDonut segments={donutSegments} />
          </Card>
        </View>
      ) : null}

      {/* ── Activity heatmap ──────────────────────────────────────────── */}
      {activity.hasSubmissionData ? (
        <View style={styles.section}>
          <SectionHeader title="Activity" />
          <Card>
            <ActivityHeatmap
              series={activity.dailySeries}
              subtitle={`${activity.weeklyUniqueSolved ?? 0} this week`}
            />
          </Card>
        </View>
      ) : null}

      {/* ── Suggested next + Pinned revision nudge ────────────────────── */}
      <View style={styles.section}>
        <SectionHeader title="Up next" />
        <Card padded={false}>
          <Pressable
            onPress={() => {
              if (nextRecommendation?.problemUrl) {
                void Linking.openURL(nextRecommendation.problemUrl);
              } else {
                router.push('/practice');
              }
            }}
            accessibilityRole="button"
            style={({ pressed }) => [styles.upNextRow, pressed && styles.pressed]}
          >
            <View style={styles.nextText}>
              <ThemedText variant="heading" numberOfLines={2}>
                {nextRecommendation
                  ? nextRecommendation.title
                  : daily.hasEnoughData
                    ? 'All caught up for now'
                    : 'Link LeetCode to unlock suggestions'}
              </ThemedText>
              <ThemedText variant="small" themeColor="muted" numberOfLines={2}>
                {nextRecommendation
                  ? nextRecommendation.explanation
                  : 'Recommendations stay grounded in your synced LeetCode history.'}
              </ThemedText>
            </View>
            {nextRecommendation && nextRecommendation.category !== 'contest_prep' ? (
              <Pressable
                onPress={() => {
                  hapticTick();
                  router.push({
                    pathname: '/problem',
                    params: { title: nextRecommendation.title },
                  });
                }}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={`Open workspace for ${nextRecommendation.title}`}
                style={({ pressed }) => [styles.dismissTarget, pressed && styles.pressed]}
              >
                <NotebookPen size={15} color={theme.muted} strokeWidth={1.75} />
              </Pressable>
            ) : null}
            <ArrowRight size={16} color={theme.strong} strokeWidth={1.75} />
          </Pressable>

          {revisionCandidate && revisionId && !revisionDismissed ? (
            <>
              <Divider />
              <Pressable
                onPress={() => {
                  const url = buildLeetCodeProblemUrl(revisionCandidate.titleSlug);
                  if (url) {
                    void Linking.openURL(url);
                  } else {
                    router.push('/practice');
                  }
                }}
                accessibilityRole="link"
                style={({ pressed }) => [styles.upNextRow, pressed && styles.pressed]}
              >
                <RotateCcw size={15} color={theme.muted} strokeWidth={1.75} />
                <View style={styles.nextText}>
                  <ThemedText variant="smallBold" numberOfLines={1}>
                    Revision due · {revisionCandidate.title}
                  </ThemedText>
                  <ThemedText variant="small" themeColor="muted">
                    Accepted {formatShortTime(revisionCandidate.submittedAt)} · re-solve from memory
                  </ThemedText>
                </View>
                <Pressable
                  onPress={() => {
                    hapticTick();
                    router.push({
                      pathname: '/problem',
                      params: { title: revisionCandidate.title },
                    });
                  }}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={`Open workspace for ${revisionCandidate.title}`}
                  style={({ pressed }) => [styles.dismissTarget, pressed && styles.pressed]}
                >
                  <NotebookPen size={15} color={theme.muted} strokeWidth={1.75} />
                </Pressable>
                <Pressable
                  onPress={() => {
                    hapticTick();
                    void dismiss(revisionId);
                  }}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="Dismiss revision suggestion"
                  style={({ pressed }) => [styles.dismissTarget, pressed && styles.pressed]}
                >
                  <X size={15} color={theme.muted} strokeWidth={1.75} />
                </Pressable>
              </Pressable>
            </>
          ) : null}
        </Card>
      </View>

      {/* ── Next contest with live countdown + 1-tap bell toggle ──────── */}
      {nextContest ? (
        <View style={styles.section}>
          <SectionHeader
            title="Next contest"
            trailing={
              <Pressable onPress={() => router.push('/contests')} accessibilityRole="link">
                <ThemedText variant="smallBold" themeColor="muted">
                  Schedule
                </ThemedText>
              </Pressable>
            }
          />
          <Card padded={false}>
            <ListRow
              onPress={() => router.push('/contests')}
              title={
                <ThemedText variant="heading" numberOfLines={1}>
                  {nextContest.name}
                </ThemedText>
              }
              subtitle={
                <View style={styles.inlineMeta}>
                  <PlatformBadge platform="leetcode" size="sm" />
                  <ThemedText variant="small" themeColor="muted">
                    {formatLocalStartShort(nextContest.startAtUtc)}
                  </ThemedText>
                </View>
              }
              trailing={
                <View style={styles.contestTrailing}>
                  {nextContestCountdown ? (
                    <ThemedText variant="code">{nextContestCountdown}</ThemedText>
                  ) : null}
                  {canRemindNextContest || nextContestReminder ? (
                    <Pressable
                      onPress={() => {
                        if (!nextContestKey) return;
                        if (nextContestReminder) {
                          void cancelReminder(db, nextContestKey);
                        } else {
                          void scheduleReminder(db, nextContest);
                        }
                      }}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={
                        nextContestReminder
                          ? `Cancel reminder for ${nextContest.name}`
                          : `Remind me before ${nextContest.name}`
                      }
                      style={({ pressed }) => [
                        styles.bellBtn,
                        nextContestReminder && { backgroundColor: theme.track },
                        pressed && styles.pressed,
                      ]}
                    >
                      {nextContestReminder ? (
                        <Bell size={15} color={theme.text} strokeWidth={2} />
                      ) : (
                        <BellOff size={15} color={theme.muted} strokeWidth={1.75} />
                      )}
                    </Pressable>
                  ) : (
                    <ChevronRight size={15} color={theme.muted} strokeWidth={1.75} />
                  )}
                </View>
              }
            />
          </Card>
        </View>
      ) : null}

      {/* ── Recent accepted ──────────────────────────────────────────── */}
      {summary.recentActivity.length > 0 ? (
        <View style={styles.section}>
          <SectionHeader
            title="Recent accepted"
            trailing={
              <Pressable onPress={() => router.push('/practice')} accessibilityRole="link">
                <ThemedText variant="smallBold" themeColor="muted">
                  Practice
                </ThemedText>
              </Pressable>
            }
          />
          <Card padded={false}>
            {summary.recentActivity.slice(0, 4).map((item, index) => (
              <ListRow
                key={item.id}
                divider={index > 0}
                onPress={item.url ? () => void Linking.openURL(item.url as string) : undefined}
                accessibilityRole={item.url ? 'link' : 'text'}
                title={
                  <ThemedText variant="heading" numberOfLines={1}>
                    {item.title}
                  </ThemedText>
                }
                subtitle={
                  <ThemedText variant="small" themeColor="muted">
                    {formatShortTime(item.submittedAt)}
                  </ThemedText>
                }
                trailing={
                  item.url ? (
                    <ExternalLink size={14} color={theme.muted} strokeWidth={1.75} />
                  ) : undefined
                }
              />
            ))}
          </Card>
        </View>
      ) : null}

      {/* ── Real SQLite-backed daily checklist ────────────────────────── */}
      <DailyChecklistSection userId={authUser?.id ?? null} dateKey={todayKey} />

      {lcError ? (
        <ThemedText variant="small" themeColor="danger">
          {lcError}
        </ThemedText>
      ) : null}
    </ScreenContainer>
  );
}

function DailyChecklistSection({ userId, dateKey }: { userId: string | null; dateKey: string }) {
  const db = useSQLiteContext();
  const theme = useTheme();
  const [items, setItems] = useState<ChecklistItem[]>([]);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void loadChecklistForDate(db, userId, dateKey)
      .then((rows) => {
        if (!cancelled) setItems(rows);
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, [db, userId, dateKey]);

  const handleAdd = async (text?: string) => {
    if (!userId) return;
    const title = (text ?? draft).trim();
    if (!title) return;
    try {
      const created = await addChecklistTask(db, userId, dateKey, title);
      setItems((prev) => [...prev, created]);
      setDraft('');
      setAdding(false);
    } catch {
      // Ignore empty input errors.
    }
  };

  const handleToggle = async (item: ChecklistItem) => {
    if (!userId) return;
    const next = !item.done;
    if (next) hapticSuccess();
    else hapticTick();
    setItems((prev) => prev.map((row) => (row.id === item.id ? { ...row, done: next } : row)));
    await toggleChecklistTask(db, userId, item.id, next);
  };

  const handleDelete = async (id: number) => {
    if (!userId) return;
    setItems((prev) => prev.filter((row) => row.id !== id));
    await deleteChecklistTask(db, userId, id);
  };

  const doneCount = items.filter((item) => item.done).length;

  return (
    <View style={styles.section}>
      <SectionHeader
        title="Checklist"
        trailing={
          <View style={styles.checklistHeaderTrailing}>
            {items.length > 0 ? (
              <ThemedText variant="code" themeColor="muted">
                {doneCount}/{items.length}
              </ThemedText>
            ) : null}
            <CircleButton
              size={30}
              onPress={() => setAdding((prev) => !prev)}
              accessibilityLabel={adding ? 'Close add task' : 'Add daily task'}
            >
              {adding ? (
                <X size={14} color={theme.strong} strokeWidth={2} />
              ) : (
                <Plus size={14} color={theme.strong} strokeWidth={2} />
              )}
            </CircleButton>
          </View>
        }
      />

      <Card padded={false}>
        {adding ? (
          <View style={styles.addRow}>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder="Add a focus task for today…"
              placeholderTextColor={theme.muted}
              autoFocus
              returnKeyType="done"
              onSubmitEditing={() => void handleAdd()}
              style={[styles.addInput, { color: theme.text }]}
            />
            <Pressable
              onPress={() => void handleAdd()}
              accessibilityRole="button"
              accessibilityLabel="Save task"
              style={({ pressed }) => [
                styles.addSaveBtn,
                { backgroundColor: theme.primaryBg },
                pressed && styles.pressed,
              ]}
            >
              <ThemedText variant="smallBold" style={{ color: theme.primaryText }}>
                Add
              </ThemedText>
            </Pressable>
          </View>
        ) : null}

        {items.length === 0 && !adding ? (
          <View style={styles.emptyChecklist}>
            <ThemedText variant="small" themeColor="muted">
              No tasks for today yet. Tap a template or + to add one.
            </ThemedText>
            <View style={styles.templateRow}>
              {QUICK_TASK_SUGGESTIONS.map((label) => (
                <Pressable
                  key={label}
                  onPress={() => void handleAdd(label)}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.templateChip,
                    { backgroundColor: theme.track },
                    pressed && styles.pressed,
                  ]}
                >
                  <ThemedText variant="label" themeColor="textSecondary">
                    + {label}
                  </ThemedText>
                </Pressable>
              ))}
            </View>
          </View>
        ) : (
          items.map((task, index) => (
            <View key={task.id}>
              {index > 0 || adding ? <Divider inset={48} /> : null}
              <SwipeRow
                onSwipeRight={() => void handleToggle(task)}
                onSwipeLeft={() => void handleDelete(task.id)}
                leftActionMode="delete"
              >
                <View style={[styles.checkRow, { backgroundColor: theme.backgroundElement }]}>
                  <Pressable
                    onPress={() => void handleToggle(task)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: task.done }}
                    style={({ pressed }) => [styles.checkTap, pressed && styles.pressed]}
                  >
                    <View
                      style={[
                        styles.checkCircle,
                        {
                          backgroundColor: task.done ? theme.accentBlue : 'transparent',
                          borderColor: task.done ? theme.accentBlue : theme.muted,
                        },
                      ]}
                    >
                      {task.done ? <Check size={12} color="#FFFFFF" strokeWidth={2.5} /> : null}
                    </View>
                    <ThemedText
                      variant="default"
                      style={[
                        styles.checkLabel,
                        task.done
                          ? { textDecorationLine: 'line-through', color: theme.muted }
                          : undefined,
                      ]}
                      numberOfLines={2}
                    >
                      {task.title}
                    </ThemedText>
                  </Pressable>
                  <Pressable
                    onPress={() => void handleDelete(task.id)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`Delete ${task.title}`}
                    style={({ pressed }) => [styles.deleteBtn, pressed && styles.pressed]}
                  >
                    <Trash2 size={14} color={theme.muted} strokeWidth={1.75} />
                  </Pressable>
                </View>
              </SwipeRow>
            </View>
          ))
        )}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    paddingTop: Spacing.two,
  },
  headerTitleCol: {
    gap: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  weekBlock: {
    gap: 10,
  },
  weekHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  streakLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  freezePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  weekStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 4,
  },
  dayCol: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
    paddingVertical: 8,
  },
  activityDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    marginTop: 1,
  },
  skeletonWrap: {
    gap: 14,
    paddingVertical: 4,
  },
  goalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  goalTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  goalMetBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  goalBar: {
    marginTop: 12,
    marginBottom: 16,
  },
  tileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    paddingTop: 14,
  },
  statTile: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  statDivider: {
    width: 1,
    height: 28,
  },
  section: {
    gap: 10,
  },
  upNextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  dismissTarget: {
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  nextText: {
    flex: 1,
    gap: 2,
  },
  inlineMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  contestTrailing: {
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
  checklistHeaderTrailing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  addInput: {
    flex: 1,
    fontFamily: Fonts.regular,
    fontSize: 14.5,
    paddingVertical: 6,
  },
  addSaveBtn: {
    borderRadius: Radius.pill,
    paddingVertical: 6,
    paddingHorizontal: 14,
  },
  emptyChecklist: {
    padding: 16,
    gap: 10,
  },
  templateRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  templateChip: {
    borderRadius: Radius.pill,
    paddingVertical: 6,
    paddingHorizontal: 11,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 8,
  },
  checkTap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  checkCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkLabel: {
    flex: 1,
  },
  deleteBtn: {
    padding: 6,
  },
  pressed: {
    opacity: 0.65,
  },
});
