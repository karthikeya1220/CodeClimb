import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import {
  ArrowRight,
  Check,
  ExternalLink,
  Filter,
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

import { toLocalDateKey } from '@/analytics/engine';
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
import {
  addUpsolveItem,
  clearDismissedRecs,
  deleteUpsolveItem,
  dismissRec,
  loadDismissedRecs,
  loadUpsolveItems,
  reviewUpsolveItem,
  snoozeUpsolveItem,
  toggleUpsolveDone,
  type UpsolveItem,
} from '@/db/upsolve';
import { PROBLEMS_FIXTURE, TOPICS_FIXTURE } from '@/fixtures/problems';
import { useTheme } from '@/hooks/use-theme';
import type { LeetCodeSnapshot } from '@/platforms/leetcode/types';
import { buildLeetCodeProblemUrl } from '@/platforms/summary';
import {
  buildDailyRecommendations,
  type PracticeRecommendation,
  type RecommendationCategory,
} from '@/recommendations/engine';
import { useAuthStore } from '@/store/auth';
import { useContestsStore } from '@/store/contests';
import { useDataStore } from '@/store/data';
import { useLeetCodeStore } from '@/store/leetcode';
import { useSettingsStore } from '@/store/settings';
import type { Difficulty, Problem } from '@/types';
import { hapticImpact, hapticSuccess, hapticTick } from '@/utils/haptics';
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

  const dailyGoal = useSettingsStore((state) => state.settings.dailyGoal);
  const lcSnapshot = useLeetCodeStore((state) => state.snapshot);
  const syncLeetCode = useLeetCodeStore((state) => state.sync);
  const lcContestSlice = useContestsStore((state) => state.platforms.leetcode);

  const [mode, setMode] = useState<PracticeTab>('today');
  const [refreshing, setRefreshing] = useState(false);
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [evaluatedAtMs, setEvaluatedAtMs] = useState(() => Date.now());

  useEffect(() => {
    if (!authUser) return;
    let cancelled = false;
    void loadDismissedRecs(db, authUser.id)
      .then((ids) => {
        if (!cancelled) setDismissedIds(ids);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [db, authUser]);

  const upcomingContests = useMemo(
    () => lcContestSlice.snapshot?.contests ?? [],
    [lcContestSlice.snapshot],
  );

  const daily = useMemo(
    () =>
      buildDailyRecommendations({
        leetcode: lcSnapshot,
        upcomingContests,
        dailyGoal,
        dismissedIds,
        nowMs: evaluatedAtMs,
      }),
    [lcSnapshot, upcomingContests, dailyGoal, dismissedIds, evaluatedAtMs],
  );

  const solvedToday = daily.solvedTodayCount;
  const goalMet = solvedToday !== null && solvedToday >= daily.dailyGoal;

  const handlePullRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      if (authUser && lcAccount) {
        await syncLeetCode(db, authUser.id, lcAccount.username);
      }
      setEvaluatedAtMs(Date.now());
    } finally {
      setRefreshing(false);
    }
  }, [authUser, db, lcAccount, syncLeetCode]);

  const handleRestoreRecommendations = async () => {
    hapticTick();
    if (authUser) {
      await clearDismissedRecs(db, authUser.id);
    }
    setDismissedIds([]);
    setEvaluatedAtMs(Date.now());
  };

  const handleDismissRecommendation = (id: string) => {
    hapticTick();
    setDismissedIds((prev) => [...prev, id]);
    if (authUser) {
      void dismissRec(db, authUser.id, id);
    }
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
          <ThemedText
            variant="small"
            style={{ color: goalMet ? theme.success : theme.muted }}
          >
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
        <LibraryMode lcSnapshot={lcSnapshot} />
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
  daily: ReturnType<typeof buildDailyRecommendations>;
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
        <HeroRecommendationCard
          recommendation={heroRec}
          onDismiss={() => onDismiss(heroRec.id)}
        />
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
                  onPress={url ? () => void Linking.openURL(url) : undefined}
                  accessibilityRole={url ? 'link' : 'text'}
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
        <Pressable
          onPress={onDismiss}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={`Dismiss ${recommendation.title}`}
          style={({ pressed }) => [styles.dismissBtn, pressed && styles.pressed]}
        >
          <X size={15} color={theme.muted} strokeWidth={1.75} />
        </Pressable>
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

  const [items, setItems] = useState<UpsolveItem[]>([]);
  const [adding, setAdding] = useState(false);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [diff, setDiff] = useState<Difficulty>('medium');
  const [dueDays, setDueDays] = useState<number>(0);
  const [todayKey] = useState(() => toLocalDateKey(Date.now()));

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void loadUpsolveItems(db, userId)
      .then((rows) => {
        if (!cancelled) setItems(rows);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [db, userId]);

  const handleAdd = async () => {
    if (!userId || !title.trim()) return;
    const created = await addUpsolveItem(db, userId, {
      title,
      difficulty: diff,
      note,
      dueInDays: dueDays,
    });
    hapticSuccess();
    setItems((prev) => [created, ...prev]);
    setTitle('');
    setNote('');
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
    const nextDue = await snoozeUpsolveItem(db, userId, item, 1);
    setItems((prev) =>
      prev.map((row) => (row.id === item.id ? { ...row, dueDate: nextDue, done: false } : row)),
    );
  };

  const handleDelete = async (id: number) => {
    if (!userId) return;
    setItems((prev) => prev.filter((row) => row.id !== id));
    await deleteUpsolveItem(db, userId, id);
  };

  const dueCount = items.filter((i) => !i.done && i.dueDate <= todayKey).length;
  const doneCount = items.filter((i) => i.done).length;

  return (
    <View style={styles.modeStack}>
      <View style={styles.queueHeader}>
        <View style={styles.flex1}>
          <ThemedText variant="section">
            {dueCount > 0 ? `${dueCount} due today` : 'Queue clear'}
          </ThemedText>
          <ThemedText variant="small" themeColor="muted">
            Tap a due problem to rate recall · swipe left to snooze
          </ThemedText>
        </View>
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
          {items.map((item, idx) => {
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
                              {isDue ? 'Due now' : item.dueDate} · R{item.reviewRound}
                              {item.note ? ` · ${item.note}` : ''}
                            </ThemedText>
                          </View>
                        </View>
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
                    {isDue && isExpanded ? (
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

      {items.length > 0 ? (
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

function LibraryMode({ lcSnapshot }: { lcSnapshot: LeetCodeSnapshot | null }) {
  const theme = useTheme();
  const [difficulty, setDifficulty] = useState<Difficulty | 'all'>('all');
  const [topic, setTopic] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const roadmap = useMemo(() => {
    const slugs = (lcSnapshot?.recentAccepted ?? []).map((s) => s.titleSlug);
    const titles = (lcSnapshot?.recentAccepted ?? []).map((s) => s.title);
    return evaluateRoadmapProgress(slugs, titles);
  }, [lcSnapshot]);

  const query = useQuery({
    queryKey: ['problems'],
    queryFn: async (): Promise<Problem[]> => PROBLEMS_FIXTURE,
  });

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const problems = query.data;
  const filtered = useMemo(
    () =>
      (problems ?? []).filter(
        (problem) =>
          (difficulty === 'all' || problem.difficulty === difficulty) &&
          (topic === null || problem.topics.includes(topic)) &&
          (!normalizedSearch ||
            problem.title.toLowerCase().includes(normalizedSearch) ||
            problem.topics.some((t) => t.toLowerCase().includes(normalizedSearch))),
      ),
    [problems, difficulty, topic, normalizedSearch],
  );

  const clearFilters = () => {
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
                  router.push({
                    pathname: '/focus',
                    params: {
                      title: entry.nextProblem.title,
                      difficulty: entry.nextProblem.difficulty,
                    },
                  });
                }
              }}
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
          subtitle={`Curated local set · ${filtered.length} shown`}
        />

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
          {TOPICS_FIXTURE.map((option) => (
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

        {query.isPending ? (
          <LoadingState label="Loading catalog…" />
        ) : query.isError ? (
          <ErrorState
            message="The problem list could not be loaded."
            onRetry={() => query.refetch()}
          />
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
              <ProblemRow key={problem.id} problem={problem} divider={index > 0} />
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
}: {
  problem: Problem;
  divider: boolean;
}) {
  return (
    <ListRow
      divider={divider}
      onPress={() => {
        hapticTick();
        router.push({
          pathname: '/focus',
          params: { title: problem.title, difficulty: problem.difficulty },
        });
      }}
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
