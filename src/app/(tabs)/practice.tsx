import { useQuery } from '@tanstack/react-query';
import { useSQLiteContext } from 'expo-sqlite';
import {
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Filter,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Timer,
  Trash2,
  X,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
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
import { ProgressBar } from '@/components/progress-bar';
import { ScreenContainer } from '@/components/screen-container';
import { SectionHeader } from '@/components/section-header';
import { SegmentedControl, type SegmentedOption } from '@/components/segmented-control';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Card, Divider } from '@/components/surface';
import { ThemedText } from '@/components/themed-text';
import { Fonts, Radius, Spacing } from '@/constants/theme';
import {
  addUpsolveItem,
  clearDismissedRecs,
  deleteUpsolveItem,
  dismissRec,
  loadDismissedRecs,
  loadUpsolveItems,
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
];

const CATEGORY_LABEL: Record<RecommendationCategory, string> = {
  revision: 'Revision',
  difficulty_progression: 'Progression',
  consistency: 'Consistency',
  contest_prep: 'Contest prep',
};

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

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

  const [difficulty, setDifficulty] = useState<Difficulty | 'all'>('all');
  const [topic, setTopic] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [catalogOpen, setCatalogOpen] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [evaluatedAtMs, setEvaluatedAtMs] = useState(() => Date.now());

  // Lightweight practice timer (25m / 45m).
  const [timerPresetMin, setTimerPresetMin] = useState<25 | 45>(25);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);

  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1_000);
    return () => clearInterval(id);
  }, [timerRunning]);

  // Load persisted dismissed recommendations.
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

  const solvedToday = daily.solvedTodayCount;

  const clearFilters = () => {
    setDifficulty('all');
    setTopic(null);
    setSearchQuery('');
  };

  const handleRefreshRecommendations = async () => {
    if (authUser) {
      await clearDismissedRecs(db, authUser.id);
    }
    setDismissedIds([]);
    setEvaluatedAtMs(Date.now());
  };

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

  const dismissRecommendation = (id: string) => {
    setDismissedIds((prev) => [...prev, id]);
    if (authUser) {
      void dismissRec(db, authUser.id, id);
    }
  };

  const selectTimerPreset = (min: 25 | 45) => {
    setTimerRunning(false);
    setTimerPresetMin(min);
    setSecondsLeft(min * 60);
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
      trailing={
        <CircleButton
          size={40}
          onPress={() => void handleRefreshRecommendations()}
          accessibilityLabel="Reset and refresh recommendations"
        >
          <RefreshCw size={17} color={theme.strong} strokeWidth={1.75} />
        </CircleButton>
      }
    >
      {/* Search bar */}
      <View style={[styles.searchBar, { backgroundColor: theme.backgroundElement }]}>
        <Search size={16} color={theme.muted} strokeWidth={1.75} />
        <TextInput
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Search problems or topics…"
          placeholderTextColor={theme.muted}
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

      {/* Open daily goal + lightweight practice timer */}
      <Card style={styles.topCard}>
        <View style={styles.goalTop}>
          <ThemedText variant="subtitle">
            {solvedToday !== null
              ? `${solvedToday} of ${daily.dailyGoal} today`
              : `Goal · ${daily.dailyGoal}/day`}
          </ThemedText>
          <ThemedText variant="small" themeColor="muted">
            {solvedToday !== null ? 'LeetCode feed' : 'Sync to track'}
          </ThemedText>
        </View>
        <ProgressBar value={solvedToday ?? 0} max={daily.dailyGoal} height={5} />

        <Divider />

        <View style={styles.timerRow}>
          <View style={styles.timerLeft}>
            <Timer size={16} color={theme.strong} strokeWidth={1.75} />
            <ThemedText variant="metric">{formatTimer(secondsLeft)}</ThemedText>
            <View style={styles.presetRow}>
              {([25, 45] as const).map((m) => (
                <Pressable
                  key={m}
                  onPress={() => selectTimerPreset(m)}
                  style={[
                    styles.timerPreset,
                    { backgroundColor: timerPresetMin === m ? theme.track : 'transparent' },
                  ]}
                >
                  <ThemedText
                    variant="label"
                    style={{ color: timerPresetMin === m ? theme.text : theme.muted }}
                  >
                    {m}m
                  </ThemedText>
                </Pressable>
              ))}
            </View>
          </View>
          <View style={styles.timerActions}>
            <CircleButton
              size={34}
              onPress={() => setTimerRunning((r) => !r)}
              accessibilityLabel={timerRunning ? 'Pause timer' : 'Start timer'}
              variant={timerRunning ? 'neutral' : 'accent'}
            >
              {timerRunning ? (
                <Pause size={14} color={theme.strong} strokeWidth={2} />
              ) : (
                <Play size={14} color={theme.primaryText} strokeWidth={2} />
              )}
            </CircleButton>
            <CircleButton
              size={34}
              onPress={() => {
                setTimerRunning(false);
                setSecondsLeft(timerPresetMin * 60);
              }}
              accessibilityLabel="Reset timer"
            >
              <RotateCcw size={14} color={theme.strong} strokeWidth={1.75} />
            </CircleButton>
          </View>
        </View>
      </Card>

      {/* Recommended practice */}
      <View style={styles.section}>
        <SectionHeader title="Recommended" subtitle={daily.dataNote} />
        {daily.recommendations.length > 0 ? (
          <Card padded={false}>
            {daily.recommendations.map((rec, index) => (
              <RecommendationRow
                key={rec.id}
                recommendation={rec}
                divider={index > 0}
                onDismiss={() => dismissRecommendation(rec.id)}
              />
            ))}
          </Card>
        ) : (
          <EmptyState
            icon={Sparkles}
            title={daily.hasEnoughData ? 'All caught up' : 'Not enough data yet'}
            description={
              daily.hasEnoughData
                ? 'You dismissed all current suggestions. Reset to restore them.'
                : 'Link and sync LeetCode to generate grounded recommendations.'
            }
            actionLabel={daily.hasEnoughData ? 'Restore' : undefined}
            onAction={daily.hasEnoughData ? () => void handleRefreshRecommendations() : undefined}
          />
        )}
      </View>

      {/* SQLite-persisted Upsolve & Revision queue */}
      <UpsolveRevisionSection
        userId={authUser?.id ?? null}
        lcSnapshot={lcSnapshot}
        searchQuery={normalizedSearch}
      />

      {/* Collapsible Sample LeetCode problem catalog */}
      <View style={styles.section}>
        <Pressable
          onPress={() => setCatalogOpen((prev) => !prev)}
          accessibilityRole="button"
          accessibilityState={{ expanded: catalogOpen }}
          style={styles.catalogToggle}
        >
          <View style={styles.flex1}>
            <ThemedText variant="section">Problem catalog</ThemedText>
            <ThemedText variant="small" themeColor="muted">
              Sample fixture list · {filtered.length} shown
            </ThemedText>
          </View>
          {catalogOpen ? (
            <ChevronUp size={18} color={theme.muted} strokeWidth={1.75} />
          ) : (
            <ChevronDown size={18} color={theme.muted} strokeWidth={1.75} />
          )}
        </Pressable>

        {catalogOpen ? (
          <>
            <SegmentedControl
              options={DIFFICULTIES}
              value={difficulty}
              onChange={setDifficulty}
              accessibilityLabel="Filter problems by difficulty"
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.topicScroll}
              contentContainerStyle={styles.topicRow}
            >
              <TopicTab
                label="All topics"
                selected={topic === null}
                onPress={() => setTopic(null)}
              />
              {TOPICS_FIXTURE.map((option) => (
                <TopicTab
                  key={option}
                  label={option}
                  selected={topic === option}
                  onPress={() => setTopic(option)}
                />
              ))}
            </ScrollView>

            {query.isPending ? (
              <LoadingState label="Loading problems…" />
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
                  <ListRow
                    key={problem.id}
                    divider={index > 0}
                    title={<ThemedText variant="heading">{problem.title}</ThemedText>}
                    subtitle={
                      <ThemedText variant="small" themeColor="muted">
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
                ))}
              </Card>
            )}
          </>
        ) : null}
      </View>
    </ScreenContainer>
  );
}

function TopicTab({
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
        styles.topicTab,
        selected && { borderBottomColor: theme.text, borderBottomWidth: 1.5 },
        pressed && styles.pressed,
      ]}
    >
      <ThemedText
        variant="smallBold"
        style={{ color: selected ? theme.text : theme.muted }}
        numberOfLines={1}
      >
        {label}
      </ThemedText>
    </Pressable>
  );
}

function RecommendationRow({
  recommendation,
  divider,
  onDismiss,
}: {
  recommendation: PracticeRecommendation;
  divider: boolean;
  onDismiss: () => void;
}) {
  const theme = useTheme();
  const isEvidence = recommendation.confidence === 'evidence';
  const url = recommendation.problemUrl;

  return (
    <ListRow
      divider={divider}
      onPress={url ? () => void Linking.openURL(url) : undefined}
      accessibilityRole={url ? 'link' : 'text'}
      title={
        <View style={styles.titleRow}>
          <ThemedText variant="heading" style={styles.flex1}>
            {recommendation.title}
          </ThemedText>
          {url ? <ExternalLink size={13} color={theme.muted} strokeWidth={1.75} /> : null}
        </View>
      }
      subtitle={
        <ThemedText variant="small" themeColor="muted">
          {recommendation.explanation}
        </ThemedText>
      }
      meta={
        <>
          <ThemedText variant="small" themeColor="muted">
            {CATEGORY_LABEL[recommendation.category]}
          </ThemedText>
          <ThemedText variant="small" style={{ color: isEvidence ? theme.success : theme.muted }}>
            {isEvidence ? 'From feed' : 'Guidance'}
          </ThemedText>
          {recommendation.difficultyLabel ? (
            <ThemedText variant="small" themeColor="muted">
              {recommendation.difficultyLabel}
            </ThemedText>
          ) : null}
        </>
      }
      trailing={
        <Pressable
          onPress={onDismiss}
          hitSlop={8}
          accessibilityLabel={`Dismiss ${recommendation.title}`}
          accessibilityRole="button"
          style={({ pressed }) => [styles.dismissBtn, pressed && styles.pressed]}
        >
          <X size={14} color={theme.muted} strokeWidth={1.75} />
        </Pressable>
      }
    />
  );
}

function UpsolveRevisionSection({
  userId,
  lcSnapshot,
  searchQuery,
}: {
  userId: string | null;
  lcSnapshot: LeetCodeSnapshot | null;
  searchQuery: string;
}) {
  const db = useSQLiteContext();
  const theme = useTheme();

  const [items, setItems] = useState<UpsolveItem[]>([]);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [diff, setDiff] = useState<Difficulty>('medium');
  const [dueDays, setDueDays] = useState(0);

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
    setItems((prev) => [created, ...prev]);
    setTitle('');
    setNote('');
    setAdding(false);
  };

  const handleToggle = async (item: UpsolveItem) => {
    if (!userId) return;
    const next = !item.done;
    setItems((prev) => prev.map((row) => (row.id === item.id ? { ...row, done: next } : row)));
    await toggleUpsolveDone(db, userId, item.id, next);
  };

  const handleDelete = async (id: number) => {
    if (!userId) return;
    setItems((prev) => prev.filter((row) => row.id !== id));
    await deleteUpsolveItem(db, userId, id);
  };

  const [todayKey] = useState(() => toLocalDateKey(Date.now()));
  const visibleItems = items.filter(
    (item) =>
      !searchQuery ||
      item.title.toLowerCase().includes(searchQuery) ||
      (item.note?.toLowerCase().includes(searchQuery) ?? false),
  );
  const recentAccepted = (lcSnapshot?.recentAccepted ?? []).slice(0, 3);
  const doneCount = items.filter((i) => i.done).length;

  return (
    <View style={styles.section}>
      <SectionHeader
        title="Upsolve & revision"
        subtitle="Saved locally in SQLite · failed attempts aren't exposed publicly"
        trailing={
          <View style={styles.headerTrailing}>
            {items.length > 0 ? (
              <ThemedText variant="code" themeColor="muted">
                {doneCount}/{items.length}
              </ThemedText>
            ) : null}
            <CircleButton
              size={30}
              onPress={() => setAdding((prev) => !prev)}
              accessibilityLabel={adding ? 'Close add problem' : 'Add problem to upsolve queue'}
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

      {adding ? (
        <Card style={styles.addCard}>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="Problem title (e.g. LRU Cache)"
            placeholderTextColor={theme.muted}
            style={[styles.formInput, { backgroundColor: theme.track, color: theme.text }]}
          />
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="Optional note (what tripped you up)"
            placeholderTextColor={theme.muted}
            style={[styles.formInput, { backgroundColor: theme.track, color: theme.text }]}
          />
          <View style={styles.chipRow}>
            {UP_DIFFICULTIES.map((d) => (
              <Pressable
                key={d}
                onPress={() => setDiff(d)}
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
                onPress={() => setDueDays(opt.days)}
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
          <Pressable
            onPress={() => void handleAdd()}
            accessibilityRole="button"
            style={[styles.saveBtn, { backgroundColor: theme.primaryBg }]}
          >
            <ThemedText variant="smallBold" style={{ color: theme.primaryText }}>
              Add to queue
            </ThemedText>
          </Pressable>
        </Card>
      ) : null}

      {recentAccepted.length > 0 ? (
        <Card padded={false}>
          {recentAccepted.map((sub, index) => {
            const url = buildLeetCodeProblemUrl(sub.titleSlug);
            return (
              <ListRow
                key={sub.id}
                divider={index > 0}
                onPress={url ? () => void Linking.openURL(url) : undefined}
                accessibilityRole={url ? 'link' : 'text'}
                title={
                  <ThemedText variant="heading" numberOfLines={1}>
                    {sub.title}
                  </ThemedText>
                }
                subtitle={
                  <ThemedText variant="small" themeColor="muted">
                    Re-solve from memory · live feed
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
      ) : null}

      <Card padded={false}>
        {visibleItems.length === 0 ? (
          <View style={styles.emptyUpsolve}>
            <ThemedText variant="small" themeColor="muted">
              Your local upsolve queue is empty. Tap + to add problems you want to revisit.
            </ThemedText>
          </View>
        ) : (
          visibleItems.map((item, index) => (
            <View key={item.id}>
              {index > 0 ? <Divider inset={48} /> : null}
              <View style={styles.checkRow}>
                <Pressable
                  onPress={() => void handleToggle(item)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: item.done }}
                  style={({ pressed }) => [styles.checkTap, pressed && styles.pressed]}
                >
                  <View
                    style={[
                      styles.checkCircle,
                      {
                        backgroundColor: item.done ? theme.accentBlue : 'transparent',
                        borderColor: item.done ? theme.accentBlue : theme.muted,
                      },
                    ]}
                  >
                    {item.done ? <Check size={12} color="#FFFFFF" strokeWidth={2.5} /> : null}
                  </View>
                  <View style={styles.checkText}>
                    <ThemedText
                      variant="default"
                      style={
                        item.done
                          ? { textDecorationLine: 'line-through', color: theme.muted }
                          : undefined
                      }
                      numberOfLines={1}
                    >
                      {item.title}
                    </ThemedText>
                    <View style={styles.inlineMeta}>
                      <DifficultyPill difficulty={item.difficulty} size="sm" />
                      <ThemedText variant="small" themeColor="muted">
                        {item.dueDate <= todayKey ? 'Due today' : `Due ${item.dueDate}`}
                        {item.note ? ` · ${item.note}` : ''}
                      </ThemedText>
                    </View>
                  </View>
                </Pressable>
                <Pressable
                  onPress={() => void handleDelete(item.id)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`Delete ${item.title}`}
                  style={({ pressed }) => [styles.deleteBtn, pressed && styles.pressed]}
                >
                  <Trash2 size={14} color={theme.muted} strokeWidth={1.75} />
                </Pressable>
              </View>
            </View>
          ))
        )}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: Radius.pill,
    paddingHorizontal: 16,
    height: 44,
  },
  searchInput: {
    flex: 1,
    fontFamily: Fonts.regular,
    fontSize: 14.5,
    height: '100%',
  },
  topCard: {
    gap: 12,
  },
  goalTop: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  timerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  timerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  presetRow: {
    flexDirection: 'row',
    gap: 4,
  },
  timerPreset: {
    borderRadius: Radius.pill,
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  timerActions: {
    flexDirection: 'row',
    gap: 8,
  },
  section: {
    gap: 10,
  },
  headerTrailing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  flex1: {
    flex: 1,
  },
  dismissBtn: {
    padding: 4,
  },
  catalogToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 2,
  },
  topicScroll: {
    marginHorizontal: -Spacing.gutter,
  },
  topicRow: {
    flexDirection: 'row',
    gap: Spacing.three,
    paddingHorizontal: Spacing.gutter,
  },
  topicTab: {
    paddingBottom: 6,
    borderBottomWidth: 1.5,
    borderBottomColor: 'transparent',
  },
  addCard: {
    gap: 10,
  },
  formInput: {
    borderRadius: Radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: Fonts.regular,
    fontSize: 14,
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
    paddingVertical: 5,
    paddingHorizontal: 10,
  },
  saveBtn: {
    borderRadius: Radius.pill,
    alignItems: 'center',
    paddingVertical: 10,
  },
  emptyUpsolve: {
    padding: 16,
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
  checkText: {
    flex: 1,
    gap: 3,
  },
  inlineMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  deleteBtn: {
    padding: 6,
  },
  pressed: {
    opacity: 0.6,
  },
});
