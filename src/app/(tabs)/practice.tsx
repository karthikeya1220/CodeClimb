import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import {
  ArrowRight,
  Check,
  ExternalLink,
  Filter,
  NotebookPen,
  Plus,
  Search,
  Sparkles,
  Timer,
  Trash2,
  X,
} from 'lucide-react-native';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { CircleButton } from '@/components/circle-button';
import { DifficultyPill } from '@/components/difficulty-pill';
import { ListRow } from '@/components/list-row';
import { PressableScale } from '@/components/pressable-scale';
import { ProgressBar } from '@/components/progress-bar';
import { ScreenContainer } from '@/components/screen-container';
import { SectionHeader } from '@/components/section-header';
import { SegmentedControl, type SegmentedOption } from '@/components/segmented-control';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Card, Divider } from '@/components/surface';
import { SwipeRow } from '@/components/swipe-row';
import { ThemedText } from '@/components/themed-text';
import { Fonts, Radius, Spacing, withAlpha } from '@/constants/theme';
import { evaluateRoadmapProgress } from '@/data/roadmap';
import { CURATED_SHEETS, getCuratedSheet, type CuratedSheetId } from '@/data/sheets';
import {
  addUpsolveItem,
  deleteUpsolveItem,
  reviewUpsolveItem,
  snoozeUpsolveItem,
  toggleUpsolveDone,
  type UpsolveItem,
} from '@/db/upsolve';
import { useDailyRecommendations } from '@/hooks/use-daily-recommendations';
import { useTheme } from '@/hooks/use-theme';
import { useTodayKey } from '@/hooks/use-today-key';
import type { LeetCodeSnapshot } from '@/platforms/leetcode/types';
import {
  dueCountForNextReminder,
  syncDueReviewReminder,
} from '@/platforms/reviews/review-reminders';
import { buildLeetCodeProblemUrl } from '@/platforms/summary';
import type {
  DailyPracticeResult,
  PracticeRecommendation,
  RecommendationCategory,
} from '@/recommendations/engine';
import { useAuthStore } from '@/store/auth';
import { useCatalogStore } from '@/store/catalog';
import { useDataStore } from '@/store/data';
import { useLeetCodeStore } from '@/store/leetcode';
import { useReviewStore } from '@/store/review';
import { useSettingsStore } from '@/store/settings';
import type { Difficulty, Problem } from '@/types';
import { hapticImpact, hapticSuccess, hapticTick } from '@/utils/haptics';
import { buildReviewForecast } from '@/utils/review-forecast';
import { previewIntervalLabel, type Sm2Quality } from '@/utils/sm2';

type PracticeTab = 'today' | 'queue' | 'library';

const PRACTICE_TABS: readonly SegmentedOption<PracticeTab>[] = [
  { value: 'today', label: 'Today' },
  { value: 'queue', label: 'Queue' },
  { value: 'library', label: 'Library' },
];

const DIFFICULTIES: readonly SegmentedOption<Difficulty | 'all'>[] = [
  { value: 'all', label: 'All' },
  { value: 'easy', label: 'Easy' },
  { value: 'medium', label: 'Medium' },
  { value: 'hard', label: 'Hard' },
];

const UP_DIFFICULTIES: readonly Difficulty[] = ['easy', 'medium', 'hard'];
const DUE_OPTIONS = [
  { days: 0, label: 'Today' },
  { days: 3, label: '3d' },
  { days: 7, label: '7d' },
] as const;

const CATEGORY_LABEL: Record<RecommendationCategory, string> = {
  revision: 'Revision',
  difficulty_progression: 'Progression',
  consistency: 'Consistency',
  contest_prep: 'Contest prep',
};

/**
 * Calm, 3-mode Practice workspace (no duplicate header reload/timer controls):
 * - Today: single hero Next Problem + quiet secondary suggestions + recent feed.
 * - Queue: swipeable SM-2 spaced-repetition upsolve list (tap due row to rate recall).
 * - Library: horizontal Pattern Roadmap strip + scoped search + smooth memoized catalog.
 */
export default function PracticeScreen() {
  const db = useSQLiteContext();
  const theme = useTheme();

  const authUser = useAuthStore((state) => state.user);
  const accounts = useDataStore((state) => state.accounts);
  const lcAccount = accounts.find((a) => a.platform === 'leetcode') ?? null;

  const lcSnapshot = useLeetCodeStore((state) => state.snapshot);
  const syncLeetCode = useLeetCodeStore((state) => state.sync);

  const catalogProblems = useCatalogStore((state) => state.problems);
  const catalogStatus = useCatalogStore((state) => state.status);
  const catalogError = useCatalogStore((state) => state.error);
  const catalogSyncing = useCatalogStore((state) => state.syncing);
  const catalogSolvedSlugs = useCatalogStore((state) => state.solvedSlugs);
  const hydrateCatalog = useCatalogStore((state) => state.hydrate);
  const refreshCatalogIfStale = useCatalogStore((state) => state.refreshIfStale);
  const syncCatalog = useCatalogStore((state) => state.sync);

  const [mode, setMode] = useState<PracticeTab>('today');
  const [refreshing, setRefreshing] = useState(false);
  const [evaluatedAtMs, setEvaluatedAtMs] = useState(() => Date.now());

  useEffect(() => {
    if (!authUser) return;
    void hydrateCatalog(db, authUser.id).then(() => refreshCatalogIfStale(db, authUser.id));
  }, [db, authUser, hydrateCatalog, refreshCatalogIfStale]);

  const {
    daily,
    dismiss: dismissRecommendation,
    restore: restoreRecommendations,
  } = useDailyRecommendations(evaluatedAtMs);

  const solvedToday = daily.solvedTodayCount;
  const goalMet = solvedToday !== null && solvedToday >= daily.dailyGoal;

  const handlePullRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      if (authUser && lcAccount) {
        await syncLeetCode(db, authUser.id, lcAccount.username);
      }
      if (authUser) {
        await refreshCatalogIfStale(db, authUser.id);
      }
      setEvaluatedAtMs(Date.now());
    } finally {
      setRefreshing(false);
    }
  }, [authUser, db, lcAccount, syncLeetCode, refreshCatalogIfStale]);

  const handleRestoreRecommendations = async () => {
    hapticTick();
    await restoreRecommendations();
    setEvaluatedAtMs(Date.now());
  };

  const handleDismissRecommendation = (id: string) => {
    hapticTick();
    dismissRecommendation(id);
  };

  return (
    <ScreenContainer
      title="Practice"
      tabBarSpace
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void handlePullRefresh()}
          tintColor={theme.muted}
          colors={[theme.accentBlue]}
        />
      }
    >
      {/* Quiet daily progress bar */}
      <View style={styles.progressStrip}>
        <View style={styles.goalTop}>
          <ThemedText variant="smallBold">
            {solvedToday !== null
              ? `${solvedToday} of ${daily.dailyGoal} solved today`
              : `Daily goal · ${daily.dailyGoal} problems`}
          </ThemedText>
          <ThemedText variant="small" style={{ color: goalMet ? theme.success : theme.muted }}>
            {goalMet ? 'Goal met' : solvedToday !== null ? 'LeetCode feed' : 'Sync to track'}
          </ThemedText>
        </View>
        <ProgressBar
          value={solvedToday ?? 0}
          max={daily.dailyGoal}
          height={5}
          color={goalMet ? theme.success : theme.accentBlue}
        />
      </View>

      {/* Primary workspace mode switcher */}
      <SegmentedControl
        options={PRACTICE_TABS}
        value={mode}
        onChange={setMode}
        accessibilityLabel="Practice workspace section"
      />

      {mode === 'today' ? (
        <TodayMode
          daily={daily}
          lcSnapshot={lcSnapshot}
          onDismiss={handleDismissRecommendation}
          onRestore={() => void handleRestoreRecommendations()}
          onOpenLibrary={() => setMode('library')}
        />
      ) : mode === 'queue' ? (
        <QueueMode userId={authUser?.id ?? null} />
      ) : (
        <LibraryMode
          lcSnapshot={lcSnapshot}
          problems={catalogProblems}
          status={catalogStatus}
          error={catalogError}
          syncing={catalogSyncing}
          solvedSlugs={catalogSolvedSlugs}
          onRetry={() => {
            if (authUser) void syncCatalog(db, authUser.id);
          }}
        />
      )}
    </ScreenContainer>
  );
}

/* ------------------------------------------------------------------ */
/* Mode 1: Today — Single calm focus card + quiet next steps          */
/* ------------------------------------------------------------------ */

function TodayMode({
  daily,
  lcSnapshot,
  onDismiss,
  onRestore,
  onOpenLibrary,
}: {
  daily: DailyPracticeResult;
  lcSnapshot: LeetCodeSnapshot | null;
  onDismiss: (id: string) => void;
  onRestore: () => void;
  onOpenLibrary: () => void;
}) {
  const theme = useTheme();
  const [heroRec, ...secondaryRecs] = daily.recommendations;
  const recentAccepted = (lcSnapshot?.recentAccepted ?? []).slice(0, 3);

  return (
    <View style={styles.modeStack}>
      {heroRec ? (
        <HeroRecommendationCard recommendation={heroRec} onDismiss={() => onDismiss(heroRec.id)} />
      ) : (
        <Card>
          <EmptyState
            icon={Sparkles}
            title={daily.hasEnoughData ? 'All caught up' : 'Ready when you are'}
            description={
              daily.hasEnoughData
                ? 'You cleared today’s suggestions. Restore them or browse the Library.'
                : 'Link and sync LeetCode to unlock personalized daily picks.'
            }
            actionLabel={daily.hasEnoughData ? 'Restore picks' : 'Browse library'}
            onAction={daily.hasEnoughData ? onRestore : onOpenLibrary}
          />
        </Card>
      )}

      {secondaryRecs.length > 0 ? (
        <View style={styles.section}>
          <SectionHeader title="Also suggested" />
          <Card padded={false}>
            {secondaryRecs.slice(0, 3).map((rec, idx) => (
              <SecondaryRecommendationRow
                key={rec.id}
                recommendation={rec}
                divider={idx > 0}
                onDismiss={() => onDismiss(rec.id)}
              />
            ))}
          </Card>
        </View>
      ) : null}

      {recentAccepted.length > 0 ? (
        <View style={styles.section}>
          <SectionHeader title="Re-solve from memory" />
          <Card padded={false}>
            {recentAccepted.map((sub, idx) => {
              const url = buildLeetCodeProblemUrl(sub.titleSlug);
              return (
                <ListRow
                  key={sub.id}
                  divider={idx > 0}
                  onPress={() => {
                    hapticTick();
                    router.push({ pathname: '/problem', params: { title: sub.title } });
                  }}
                  accessibilityRole="button"
                  title={
                    <ThemedText variant="heading" numberOfLines={1}>
                      {sub.title}
                    </ThemedText>
                  }
                  subtitle={
                    <ThemedText variant="small" themeColor="muted">
                      Recent accepted · live feed
                    </ThemedText>
                  }
                  trailing={
                    url ? (
                      <ExternalLink size={14} color={theme.muted} strokeWidth={1.75} />
                    ) : undefined
                  }
                />
              );
            })}
          </Card>
        </View>
      ) : null}

      <ThemedText variant="small" themeColor="textMuted" style={styles.footnote}>
        {daily.dataNote}
      </ThemedText>
    </View>
  );
}

function HeroRecommendationCard({
  recommendation,
  onDismiss,
}: {
  recommendation: PracticeRecommendation;
  onDismiss: () => void;
}) {
  const url = recommendation.problemUrl;

  return (
    <Card tone="inverted" style={styles.heroCard}>
      <View style={styles.heroTop}>
        <View style={styles.heroTag}>
          <ThemedText variant="eyebrow" style={{ color: 'rgba(255,255,255,0.72)' }}>
            {CATEGORY_LABEL[recommendation.category]}
          </ThemedText>
        </View>
        <Pressable
          onPress={onDismiss}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={`Dismiss ${recommendation.title}`}
          style={({ pressed }) => [styles.heroDismiss, pressed && styles.pressed]}
        >
          <X size={16} color="rgba(255,255,255,0.62)" strokeWidth={1.85} />
        </Pressable>
      </View>

      <ThemedText variant="title" style={styles.heroTitle} numberOfLines={2}>
        {recommendation.title}
      </ThemedText>
      <ThemedText variant="small" style={styles.heroBody}>
        {recommendation.explanation}
      </ThemedText>

      <View style={styles.heroActions}>
        <PressableScale
          onPress={() => {
            hapticImpact();
            if (url) {
              void Linking.openURL(url);
            } else {
              router.push({
                pathname: '/focus',
                params: { title: recommendation.title },
              });
            }
          }}
          style={styles.heroPrimaryBtn}
          accessibilityRole="button"
        >
          <ThemedText variant="smallBold" style={{ color: '#121210' }}>
            {url ? 'Open problem' : 'Start session'}
          </ThemedText>
          <ArrowRight size={14} color="#121210" strokeWidth={2.2} />
        </PressableScale>

        <PressableScale
          onPress={() => {
            hapticImpact();
            router.push({
              pathname: '/focus',
              params: { title: recommendation.title },
            });
          }}
          style={[styles.heroGhostBtn, { borderColor: withAlpha('#FFFFFF', 0.2) }]}
          accessibilityRole="button"
          accessibilityLabel="Open in Focus Mode"
        >
          <Timer size={14} color="#FFFFFF" strokeWidth={1.9} />
          <ThemedText variant="smallBold" style={{ color: '#FFFFFF' }}>
            Focus
          </ThemedText>
        </PressableScale>
      </View>
    </Card>
  );
}

function SecondaryRecommendationRow({
  recommendation,
  divider,
  onDismiss,
}: {
  recommendation: PracticeRecommendation;
  divider: boolean;
  onDismiss: () => void;
}) {
  const theme = useTheme();
  const url = recommendation.problemUrl;

  return (
    <ListRow
      divider={divider}
      onPress={url ? () => void Linking.openURL(url) : undefined}
      accessibilityRole={url ? 'link' : 'text'}
      title={
        <ThemedText variant="heading" numberOfLines={1}>
          {recommendation.title}
        </ThemedText>
      }
      subtitle={
        <ThemedText variant="small" themeColor="muted" numberOfLines={2}>
          {CATEGORY_LABEL[recommendation.category]} · {recommendation.explanation}
        </ThemedText>
      }
      trailing={
        <View style={styles.rowTrailing}>
          <Pressable
            onPress={() =>
              router.push({
                pathname: '/problem',
                params: { title: recommendation.title },
              })
            }
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={`Open workspace for ${recommendation.title}`}
            style={({ pressed }) => [styles.dismissBtn, pressed && styles.pressed]}
          >
            <NotebookPen size={15} color={theme.muted} strokeWidth={1.75} />
          </Pressable>
          <Pressable
            onPress={onDismiss}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={`Dismiss ${recommendation.title}`}
            style={({ pressed }) => [styles.dismissBtn, pressed && styles.pressed]}
          >
            <X size={15} color={theme.muted} strokeWidth={1.75} />
          </Pressable>
        </View>
      }
    />
  );
}

/* ------------------------------------------------------------------ */
/* Mode 2: Queue — Calm swipeable SM-2 spaced repetition              */
/* ------------------------------------------------------------------ */

function QueueMode({ userId }: { userId: string | null }) {
  const db = useSQLiteContext();
  const theme = useTheme();
  const smartReminderEnabled = useSettingsStore((state) => state.settings.smartReminderEnabled);

  const items = useReviewStore((state) => state.items);
  const setItems = useReviewStore((state) => state.setItems);
  const loadReviews = useReviewStore((state) => state.load);

  const [adding, setAdding] = useState(false);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [reviewAll, setReviewAll] = useState(false);
  const [deck, setDeck] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [topic, setTopic] = useState('');
  const [diff, setDiff] = useState<Difficulty>('medium');
  const [dueDays, setDueDays] = useState<number>(0);
  const todayKey = useTodayKey();

  useEffect(() => {
    if (!userId) return;
    void loadReviews(db, userId);
  }, [db, userId, loadReviews]);

  // Keep the "reviews due today" local reminder in sync with the queue.
  // Re-runs daily (todayKey) so the DAILY trigger's static count refreshes.
  useEffect(() => {
    if (!userId) return;
    const due = dueCountForNextReminder(items);
    void syncDueReviewReminder({ dueCount: due, enabled: smartReminderEnabled });
  }, [items, todayKey, smartReminderEnabled, userId]);

  const handleAdd = async () => {
    if (!userId || !title.trim()) return;
    const created = await addUpsolveItem(db, userId, {
      title,
      difficulty: diff,
      note,
      topic,
      dueInDays: dueDays,
    });
    hapticSuccess();
    setItems((prev) => [created, ...prev]);
    setTitle('');
    setNote('');
    setTopic('');
    setAdding(false);
  };

  const handleToggle = async (item: UpsolveItem) => {
    if (!userId) return;
    const next = !item.done;
    if (next) hapticSuccess();
    else hapticTick();
    setItems((prev) => prev.map((row) => (row.id === item.id ? { ...row, done: next } : row)));
    await toggleUpsolveDone(db, userId, item.id, next);
  };

  const handleReview = async (item: UpsolveItem, quality: Sm2Quality) => {
    if (!userId) return;
    hapticSuccess();
    const updated = await reviewUpsolveItem(db, userId, item, quality);
    setItems((prev) => prev.map((row) => (row.id === item.id ? updated : row)));
    setExpandedId(null);
  };

  const handleSnooze = async (item: UpsolveItem) => {
    if (!userId) return;
    hapticImpact();
    // Snoozing counts as an SM-2 lapse: ease drops and repetitions reset.
    const updated = await snoozeUpsolveItem(db, userId, item, 1);
    setItems((prev) => prev.map((row) => (row.id === item.id ? updated : row)));
  };

  const handleDelete = async (id: number) => {
    if (!userId) return;
    setItems((prev) => prev.filter((row) => row.id !== id));
    await deleteUpsolveItem(db, userId, id);
  };

  const topics = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) {
      if (item.topic) set.add(item.topic);
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [items]);
  const activeDeck = deck && topics.includes(deck) ? deck : null;
  const visibleItems = useMemo(
    () => (activeDeck ? items.filter((item) => item.topic === activeDeck) : items),
    [items, activeDeck],
  );
  const dayAnchorMs = useMemo(() => new Date(`${todayKey}T12:00:00`).getTime(), [todayKey]);
  const forecast = useMemo(
    () => buildReviewForecast(visibleItems, dayAnchorMs),
    [visibleItems, dayAnchorMs],
  );
  const peakDayCount = Math.max(1, ...forecast.days.map((day) => day.count));
  const dueCount = visibleItems.filter((i) => !i.done && i.dueDate <= todayKey).length;
  // Deck-scoped so it matches the deck-scoped dueCount shown above it.
  const doneCount = visibleItems.filter((i) => i.done).length;

  return (
    <View style={styles.modeStack}>
      <View style={styles.queueHeader}>
        <View style={styles.flex1}>
          <ThemedText variant="section">
            {activeDeck
              ? `${activeDeck} · ${dueCount} due`
              : dueCount > 0
                ? `${dueCount} due today`
                : 'Queue clear'}
          </ThemedText>
          <ThemedText variant="small" themeColor="muted">
            Tap a due problem to rate recall · swipe left to snooze
          </ThemedText>
        </View>
        {dueCount > 1 ? (
          <Pressable
            onPress={() => {
              hapticTick();
              setReviewAll((prev) => !prev);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: reviewAll }}
            accessibilityLabel={
              reviewAll ? 'Hide rating buttons' : 'Show rating buttons for all due reviews'
            }
            style={[
              styles.smallChip,
              { backgroundColor: reviewAll ? theme.primaryBg : theme.track },
            ]}
          >
            <ThemedText
              variant="label"
              style={{ color: reviewAll ? theme.primaryText : theme.muted }}
            >
              {reviewAll ? 'Hide' : 'Review all'}
            </ThemedText>
          </Pressable>
        ) : null}
        <CircleButton
          size={36}
          onPress={() => {
            hapticTick();
            setAdding((prev) => !prev);
          }}
          accessibilityLabel={adding ? 'Close add form' : 'Add problem to upsolve queue'}
        >
          {adding ? (
            <X size={16} color={theme.strong} strokeWidth={2} />
          ) : (
            <Plus size={16} color={theme.strong} strokeWidth={2} />
          )}
        </CircleButton>
      </View>

      {/* Per-topic decks */}
      {topics.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          overScrollMode="never"
          style={styles.topicScroll}
          contentContainerStyle={styles.topicRow}
        >
          <TopicChip
            label="All decks"
            selected={activeDeck === null}
            onPress={() => {
              hapticTick();
              setDeck(null);
            }}
          />
          {topics.map((name) => (
            <TopicChip
              key={name}
              label={name}
              selected={activeDeck === name}
              onPress={() => {
                hapticTick();
                setDeck(name);
              }}
            />
          ))}
        </ScrollView>
      ) : null}

      {/* Retention forecast: due load + ease distribution */}
      {visibleItems.length > 0 ? (
        <Card style={styles.forecastCard}>
          <View style={styles.forecastMetrics}>
            <View style={styles.forecastCell}>
              <ThemedText variant="subtitle">{forecast.dueNowCount}</ThemedText>
              <ThemedText variant="eyebrow" themeColor="muted">
                Due now
              </ThemedText>
            </View>
            <View style={styles.forecastCell}>
              <ThemedText variant="subtitle">{forecast.dueThisWeekCount}</ThemedText>
              <ThemedText variant="eyebrow" themeColor="muted">
                This week
              </ThemedText>
            </View>
            <View style={styles.forecastCell}>
              <ThemedText variant="subtitle">
                {forecast.averageEase !== null ? forecast.averageEase.toFixed(2) : '—'}
              </ThemedText>
              <ThemedText variant="eyebrow" themeColor="muted">
                Avg ease
              </ThemedText>
            </View>
          </View>
          <View
            style={styles.forecastBars}
            accessible
            accessibilityLabel={`Reviews due over the next 7 days: ${forecast.days.map((day) => day.count).join(', ')}`}
          >
            {forecast.days.map((day) => {
              const label = new Date(`${day.dateKey}T12:00:00`).toLocaleDateString(undefined, {
                weekday: 'narrow',
              });
              const height = day.count > 0 ? Math.max(4, (day.count / peakDayCount) * 24) : 2;
              return (
                <View key={day.dateKey} style={styles.forecastDay}>
                  <View style={styles.forecastBarTrack}>
                    <View
                      style={[
                        styles.forecastBar,
                        {
                          height,
                          backgroundColor:
                            day.dateKey === todayKey ? theme.accentBlue : theme.muted,
                        },
                      ]}
                    />
                  </View>
                  <ThemedText variant="eyebrow" themeColor="muted" style={styles.forecastDayLabel}>
                    {label}
                  </ThemedText>
                </View>
              );
            })}
          </View>
          <ThemedText variant="small" themeColor="muted">
            Ease: {forecast.ease.low} hard · {forecast.ease.steady} steady · {forecast.ease.high}{' '}
            easy
          </ThemedText>
        </Card>
      ) : null}

      {adding ? (
        <Card style={styles.addCard}>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="Problem title (e.g. LRU Cache)"
            placeholderTextColor={theme.textMuted}
            style={[
              styles.formInput,
              {
                backgroundColor: theme.backgroundSecondary,
                borderColor: theme.borderStrong,
                color: theme.text,
              },
            ]}
          />
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="Key takeaway or mistake to remember"
            placeholderTextColor={theme.textMuted}
            style={[
              styles.formInput,
              {
                backgroundColor: theme.backgroundSecondary,
                borderColor: theme.borderStrong,
                color: theme.text,
              },
            ]}
          />
          <TextInput
            value={topic}
            onChangeText={setTopic}
            placeholder="Pattern or topic for a deck (optional, e.g. Graphs)"
            placeholderTextColor={theme.textMuted}
            accessibilityLabel="Pattern or topic for a deck"
            style={[
              styles.formInput,
              {
                backgroundColor: theme.backgroundSecondary,
                borderColor: theme.borderStrong,
                color: theme.text,
              },
            ]}
          />
          <View style={styles.chipRow}>
            {UP_DIFFICULTIES.map((d) => (
              <Pressable
                key={d}
                onPress={() => {
                  hapticTick();
                  setDiff(d);
                }}
                style={[
                  styles.smallChip,
                  { backgroundColor: diff === d ? theme.primaryBg : theme.track },
                ]}
              >
                <ThemedText
                  variant="label"
                  style={{
                    color: diff === d ? theme.primaryText : theme.muted,
                    textTransform: 'capitalize',
                  }}
                >
                  {d}
                </ThemedText>
              </Pressable>
            ))}
            <View style={styles.chipSpacer} />
            {DUE_OPTIONS.map((opt) => (
              <Pressable
                key={opt.days}
                onPress={() => {
                  hapticTick();
                  setDueDays(opt.days);
                }}
                style={[
                  styles.smallChip,
                  { backgroundColor: dueDays === opt.days ? theme.primaryBg : theme.track },
                ]}
              >
                <ThemedText
                  variant="label"
                  style={{ color: dueDays === opt.days ? theme.primaryText : theme.muted }}
                >
                  {opt.label}
                </ThemedText>
              </Pressable>
            ))}
          </View>
          <PressableScale
            onPress={() => void handleAdd()}
            style={[styles.saveBtn, { backgroundColor: theme.primaryBg }]}
            accessibilityRole="button"
          >
            <ThemedText variant="smallBold" style={{ color: theme.primaryText }}>
              Add to queue
            </ThemedText>
          </PressableScale>
        </Card>
      ) : null}

      {items.length === 0 ? (
        <Card>
          <EmptyState
            icon={Plus}
            title="No upsolve items yet"
            description="Add problems that tripped you up and review them on an SM-2 schedule."
            actionLabel="Add problem"
            onAction={() => setAdding(true)}
          />
        </Card>
      ) : (
        <Card padded={false}>
          {visibleItems.map((item, idx) => {
            const isDue = !item.done && item.dueDate <= todayKey;
            const isExpanded = expandedId === item.id;
            const sm2State = {
              easeFactor: item.easeFactor,
              intervalDays: item.intervalDays,
              repetitions: item.repetitions,
            };
            return (
              <View key={item.id}>
                {idx > 0 ? <Divider inset={48} /> : null}
                <SwipeRow
                  onSwipeRight={() => void handleToggle(item)}
                  onSwipeLeft={() => void handleSnooze(item)}
                  leftActionMode="snooze"
                >
                  <View style={{ backgroundColor: theme.backgroundElement }}>
                    <View style={styles.checkRow}>
                      <Pressable
                        onPress={() => {
                          if (isDue) {
                            hapticTick();
                            setExpandedId((curr) => (curr === item.id ? null : item.id));
                          } else {
                            void handleToggle(item);
                          }
                        }}
                        accessibilityRole="button"
                        style={({ pressed }) => [styles.checkTap, pressed && styles.pressed]}
                      >
                        <Pressable
                          onPress={() => void handleToggle(item)}
                          hitSlop={8}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: item.done }}
                          style={[
                            styles.checkCircle,
                            {
                              backgroundColor: item.done ? theme.accentBlue : 'transparent',
                              borderColor: item.done ? theme.accentBlue : theme.muted,
                            },
                          ]}
                        >
                          {item.done ? <Check size={12} color="#FFFFFF" strokeWidth={2.5} /> : null}
                        </Pressable>

                        <View style={styles.checkText}>
                          <ThemedText
                            variant="heading"
                            numberOfLines={1}
                            style={
                              item.done
                                ? { textDecorationLine: 'line-through', color: theme.muted }
                                : undefined
                            }
                          >
                            {item.title}
                          </ThemedText>
                          <View style={styles.inlineMeta}>
                            <DifficultyPill difficulty={item.difficulty} size="sm" />
                            <ThemedText variant="small" themeColor="muted" numberOfLines={1}>
                              {isDue ? 'Due now' : item.dueDate}
                              {item.repetitions > 0 ? ` · R${item.repetitions}` : ''}
                              {item.topic ? ` · ${item.topic}` : ''}
                              {item.note ? ` · ${item.note}` : ''}
                            </ThemedText>
                          </View>
                        </View>
                      </Pressable>

                      <Pressable
                        onPress={() =>
                          router.push({ pathname: '/problem', params: { title: item.title } })
                        }
                        hitSlop={10}
                        accessibilityRole="button"
                        accessibilityLabel={`Open notes for ${item.title}`}
                        style={({ pressed }) => [styles.deleteBtn, pressed && styles.pressed]}
                      >
                        <NotebookPen size={14} color={theme.muted} strokeWidth={1.75} />
                      </Pressable>
                      <Pressable
                        onPress={() => void handleDelete(item.id)}
                        hitSlop={10}
                        accessibilityRole="button"
                        accessibilityLabel={`Delete ${item.title}`}
                        style={({ pressed }) => [styles.deleteBtn, pressed && styles.pressed]}
                      >
                        <Trash2 size={14} color={theme.muted} strokeWidth={1.75} />
                      </Pressable>
                    </View>

                    {/* Calm progressive disclosure: SM-2 buttons appear only when tapped */}
                    {isDue && (isExpanded || reviewAll) ? (
                      <View style={styles.sm2Row}>
                        {(
                          [
                            { q: 0, label: 'Again', color: theme.danger },
                            { q: 3, label: 'Hard', color: theme.warning },
                            { q: 4, label: 'Good', color: theme.accentBlue },
                            { q: 5, label: 'Easy', color: theme.success },
                          ] as const
                        ).map((btn) => (
                          <Pressable
                            key={btn.q}
                            onPress={() => void handleReview(item, btn.q)}
                            accessibilityRole="button"
                            accessibilityLabel={`Rate recall ${btn.label}`}
                            style={({ pressed }) => [
                              styles.sm2Btn,
                              { backgroundColor: withAlpha(btn.color, 0.13) },
                              pressed && styles.pressed,
                            ]}
                          >
                            <ThemedText
                              variant="eyebrow"
                              style={{ color: btn.color, fontSize: 10 }}
                            >
                              {btn.label} · {previewIntervalLabel(sm2State, btn.q)}
                            </ThemedText>
                          </Pressable>
                        ))}
                      </View>
                    ) : null}
                  </View>
                </SwipeRow>
              </View>
            );
          })}
        </Card>
      )}

      {visibleItems.length > 0 ? (
        <ThemedText variant="small" themeColor="textMuted" style={styles.footnote}>
          {doneCount} completed · stored privately on this device
        </ThemedText>
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Mode 3: Library — Horizontal Roadmap + Smooth Searchable Catalog   */
/* ------------------------------------------------------------------ */

function LibraryMode({
  lcSnapshot,
  problems,
  status,
  error,
  syncing,
  solvedSlugs,
  onRetry,
}: {
  lcSnapshot: LeetCodeSnapshot | null;
  problems: Problem[];
  status: 'idle' | 'loading' | 'ready' | 'error';
  error: string | null;
  syncing: boolean;
  solvedSlugs: string[];
  onRetry: () => void;
}) {
  const theme = useTheme();
  const [sheetId, setSheetId] = useState<CuratedSheetId | null>(null);
  const [difficulty, setDifficulty] = useState<Difficulty | 'all'>('all');
  const [topic, setTopic] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const solvedSet = useMemo(
    () => new Set([...solvedSlugs, ...(lcSnapshot?.recentAccepted ?? []).map((s) => s.titleSlug)]),
    [solvedSlugs, lcSnapshot],
  );
  const sheet = useMemo(() => getCuratedSheet(sheetId), [sheetId]);
  const sheetSlugSet = useMemo(() => new Set(sheet?.slugs ?? []), [sheet]);
  const sheetSolvedCount = useMemo(
    () => (sheet ? sheet.slugs.filter((slug) => solvedSet.has(slug)).length : 0),
    [sheet, solvedSet],
  );

  const roadmap = useMemo(() => {
    const titles = (lcSnapshot?.recentAccepted ?? []).map((s) => s.title);
    return evaluateRoadmapProgress([...solvedSet], titles);
  }, [solvedSet, lcSnapshot]);

  const topics = useMemo(() => {
    const counts = new Map<string, number>();
    for (const problem of problems) {
      for (const name of problem.topics) {
        counts.set(name, (counts.get(name) ?? 0) + 1);
      }
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 16)
      .map(([name]) => name);
  }, [problems]);

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      problems.filter(
        (problem) =>
          (sheetId === null || sheetSlugSet.has(problem.id)) &&
          (difficulty === 'all' || problem.difficulty === difficulty) &&
          (topic === null || problem.topics.includes(topic)) &&
          (!normalizedSearch ||
            problem.title.toLowerCase().includes(normalizedSearch) ||
            problem.topics.some((t) => t.toLowerCase().includes(normalizedSearch))),
      ),
    [problems, sheetId, sheetSlugSet, difficulty, topic, normalizedSearch],
  );

  const clearFilters = () => {
    setSheetId(null);
    setDifficulty('all');
    setTopic(null);
    setSearchQuery('');
  };

  return (
    <View style={styles.modeStack}>
      {/* Horizontal Pattern Roadmap rail */}
      <View style={styles.section}>
        <SectionHeader title="Pattern roadmap" subtitle="Offline curated classics" />
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          overScrollMode="never"
          style={styles.roadmapScroll}
          contentContainerStyle={styles.roadmapContent}
        >
          {roadmap.map((entry) => (
            <PressableScale
              key={entry.pattern.id}
              onPress={() => {
                if (entry.nextProblem) {
                  hapticImpact();
                  void Linking.openURL(entry.nextProblem.url);
                }
              }}
              accessibilityRole="button"
              accessibilityLabel={`${entry.pattern.title} roadmap, ${entry.solvedCount} of ${entry.totalCount} solved${entry.nextProblem ? `, next: ${entry.nextProblem.title}` : ''}`}
              style={[styles.roadmapCard, { backgroundColor: theme.backgroundElement }]}
            >
              <View style={styles.roadmapTop}>
                <ThemedText variant="heading" numberOfLines={1} style={styles.flex1}>
                  {entry.pattern.title}
                </ThemedText>
                <ThemedText variant="code" themeColor="muted">
                  {entry.solvedCount}/{entry.totalCount}
                </ThemedText>
              </View>
              <ProgressBar
                value={entry.solvedCount}
                max={entry.totalCount}
                height={4}
                color={entry.solvedCount === entry.totalCount ? theme.success : theme.accentBlue}
              />
              <ThemedText variant="small" themeColor="muted" numberOfLines={1}>
                {entry.nextProblem ? `Next: ${entry.nextProblem.title}` : 'Complete in feed'}
              </ThemedText>
            </PressableScale>
          ))}
        </ScrollView>
      </View>

      {/* Scoped Search + Smooth Catalog */}
      <View style={styles.section}>
        <SectionHeader
          title="Catalog"
          subtitle={
            sheet
              ? `${sheet.name} · ${sheetSolvedCount}/${sheet.slugs.length} solved · ${filtered.length} shown`
              : `LeetCode set · ${filtered.length} of ${problems.length} shown · ${solvedSet.size} solved from your synced history`
          }
        />

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          overScrollMode="never"
          style={styles.topicScroll}
          contentContainerStyle={styles.topicRow}
        >
          <TopicChip
            label="All sets"
            selected={sheetId === null}
            onPress={() => {
              hapticTick();
              setSheetId(null);
            }}
          />
          {CURATED_SHEETS.map((option) => (
            <TopicChip
              key={option.id}
              label={option.name}
              selected={sheetId === option.id}
              onPress={() => {
                hapticTick();
                setSheetId(option.id);
              }}
            />
          ))}
        </ScrollView>

        <View style={[styles.searchBar, { backgroundColor: theme.backgroundElement }]}>
          <Search size={16} color={theme.muted} strokeWidth={1.75} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search problems or topics…"
            placeholderTextColor={theme.textMuted}
            returnKeyType="search"
            style={[styles.searchInput, { color: theme.text }]}
          />
          {searchQuery.length > 0 ? (
            <Pressable
              onPress={() => setSearchQuery('')}
              hitSlop={8}
              accessibilityLabel="Clear search"
            >
              <X size={15} color={theme.muted} strokeWidth={1.75} />
            </Pressable>
          ) : null}
        </View>

        <SegmentedControl
          options={DIFFICULTIES}
          value={difficulty}
          onChange={setDifficulty}
          accessibilityLabel="Filter catalog by difficulty"
        />

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          overScrollMode="never"
          style={styles.topicScroll}
          contentContainerStyle={styles.topicRow}
        >
          <TopicChip
            label="All topics"
            selected={topic === null}
            onPress={() => {
              hapticTick();
              setTopic(null);
            }}
          />
          {topics.map((option) => (
            <TopicChip
              key={option}
              label={option}
              selected={topic === option}
              onPress={() => {
                hapticTick();
                setTopic(option);
              }}
            />
          ))}
        </ScrollView>

        {status === 'error' && problems.length === 0 ? (
          <ErrorState
            message={error ?? 'The problem catalog could not be loaded.'}
            onRetry={onRetry}
          />
        ) : problems.length === 0 ? (
          <LoadingState label={syncing ? 'Loading LeetCode catalog…' : 'Loading catalog…'} />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Filter}
            title="No problems match"
            description="Try a different difficulty, topic, or search query."
            actionLabel="Clear filters"
            onAction={clearFilters}
          />
        ) : (
          <Card padded={false}>
            {filtered.map((problem, index) => (
              <ProblemRow
                key={problem.id}
                problem={problem}
                divider={index > 0}
                solved={solvedSet.has(problem.id)}
              />
            ))}
          </Card>
        )}
      </View>
    </View>
  );
}

const ProblemRow = memo(function ProblemRow({
  problem,
  divider,
  solved,
}: {
  problem: Problem;
  divider: boolean;
  solved: boolean;
}) {
  const theme = useTheme();
  const url = buildLeetCodeProblemUrl(problem.id);

  return (
    <ListRow
      divider={divider}
      onPress={() => {
        hapticTick();
        // Primary action is the in-app workspace (notes + attempt history);
        // the external link stays available as a trailing affordance.
        router.push({
          pathname: '/problem',
          params: { title: problem.title },
        });
      }}
      accessibilityRole="button"
      trailing={
        <View style={styles.rowTrailing}>
          {solved ? <Check size={14} color={theme.success} strokeWidth={2.2} /> : null}
          {url ? (
            <Pressable
              onPress={() => void Linking.openURL(url)}
              hitSlop={10}
              accessibilityRole="link"
              accessibilityLabel={`Open ${problem.title} on LeetCode`}
            >
              <ExternalLink size={14} color={theme.muted} strokeWidth={1.75} />
            </Pressable>
          ) : null}
        </View>
      }
      title={
        <ThemedText variant="heading" numberOfLines={1}>
          {problem.title}
        </ThemedText>
      }
      subtitle={
        <ThemedText variant="small" themeColor="muted" numberOfLines={1}>
          {problem.topics.join(' · ')}
        </ThemedText>
      }
      meta={
        <>
          <DifficultyPill difficulty={problem.difficulty} size="sm" />
          {problem.isPaidOnly ? (
            <ThemedText variant="label" style={{ color: theme.muted }}>
              Premium
            </ThemedText>
          ) : null}
          <ThemedText variant="small" themeColor="muted">
            {problem.acceptance}% · ~{problem.estimatedMinutes}m
          </ThemedText>
        </>
      }
    />
  );
});

function TopicChip({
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
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.topicChip,
        { backgroundColor: selected ? theme.primaryBg : theme.track },
        pressed && styles.pressed,
      ]}
    >
      <ThemedText
        variant="label"
        style={{ color: selected ? theme.primaryText : theme.muted }}
        numberOfLines={1}
      >
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  progressStrip: {
    gap: 8,
  },
  goalTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modeStack: {
    gap: 20,
  },
  section: {
    gap: 10,
  },
  flex1: {
    flex: 1,
  },
  footnote: {
    textAlign: 'center',
    paddingHorizontal: 8,
  },
  rowTrailing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  heroCard: {
    gap: 12,
    padding: 20,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroTag: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.pill,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  heroDismiss: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: {
    color: '#FFFFFF',
  },
  heroBody: {
    color: 'rgba(255,255,255,0.74)',
    lineHeight: 20,
  },
  heroActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  heroPrimaryBtn: {
    flex: 1,
    height: 44,
    borderRadius: Radius.pill,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingLeft: 16,
    paddingRight: 14,
  },
  heroGhostBtn: {
    height: 44,
    borderRadius: Radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 16,
  },
  dismissBtn: {
    padding: 4,
  },
  queueHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 2,
  },
  addCard: {
    gap: 10,
  },
  formInput: {
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontFamily: Fonts.regular,
    fontSize: 14.5,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  chipSpacer: {
    width: 6,
  },
  smallChip: {
    borderRadius: Radius.pill,
    paddingVertical: 6,
    paddingHorizontal: 11,
  },
  saveBtn: {
    height: 44,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 10,
    minHeight: 58,
  },
  checkTap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  checkCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkText: {
    flex: 1,
    gap: 3,
  },
  inlineMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  deleteBtn: {
    padding: 6,
  },
  sm2Row: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  forecastCard: {
    gap: 12,
  },
  forecastMetrics: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  forecastCell: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  forecastBars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 6,
    height: 46,
  },
  forecastDay: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  forecastBarTrack: {
    height: 26,
    justifyContent: 'flex-end',
  },
  forecastBar: {
    width: 8,
    borderRadius: 4,
  },
  forecastDayLabel: {
    fontSize: 9,
  },
  sm2Btn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roadmapScroll: {
    marginHorizontal: -Spacing.gutter,
  },
  roadmapContent: {
    paddingHorizontal: Spacing.gutter,
    gap: 10,
  },
  roadmapCard: {
    width: 210,
    borderRadius: Radius.lg,
    padding: 14,
    gap: 10,
  },
  roadmapTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: Radius.md,
    paddingHorizontal: 14,
    minHeight: 46,
  },
  searchInput: {
    flex: 1,
    fontFamily: Fonts.regular,
    fontSize: 15,
    paddingVertical: 10,
  },
  topicScroll: {
    marginHorizontal: -Spacing.gutter,
  },
  topicRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: Spacing.gutter,
    paddingVertical: 2,
  },
  topicChip: {
    paddingVertical: 7,
    paddingHorizontal: 13,
    borderRadius: Radius.pill,
    minHeight: 34,
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.65,
  },
});
