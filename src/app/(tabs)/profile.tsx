import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import {
  BarChart3,
  ChevronRight,
  KeyRound,
  LogOut,
  Minus,
  Moon,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
  Shield,
  Sun,
  Target,
  Timer,
  Zap,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { CircleButton } from '@/components/circle-button';
import { PrimaryButton } from '@/components/form-fields';
import { ListRow } from '@/components/list-row';
import { PlatformBadge } from '@/components/platform-badge';
import { RollingNumber } from '@/components/rolling-number';
import { ScreenContainer } from '@/components/screen-container';
import { SectionHeader } from '@/components/section-header';
import { SegmentedControl, type SegmentedOption } from '@/components/segmented-control';
import { ErrorState, LoadingState, Notice } from '@/components/states';
import { Card, Divider } from '@/components/surface';
import { ThemedText } from '@/components/themed-text';
import { Fonts, Radius, withAlpha } from '@/constants/theme';
import { loadRecentFocusSessions } from '@/db/focus';
import { useColorSchemePreference, useTheme } from '@/hooks/use-theme';
import { validateDisplayName } from '@/lib/validation';
import { cancelSmartDailyReminder } from '@/platforms/contests/smart-reminders';
import { cancelDueReviewReminder } from '@/platforms/reviews/review-reminders';
import { useAuthStore } from '@/store/auth';
import { useDataStore } from '@/store/data';
import { useLeetCodeStore } from '@/store/leetcode';
import { useSettingsStore } from '@/store/settings';
import type { AppSettings, ThemePreference, VerificationStatus } from '@/types';
import { hapticImpact, hapticSuccess, hapticTick, hapticWarning } from '@/utils/haptics';

const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';

const THEME_OPTIONS: readonly SegmentedOption<ThemePreference>[] = [
  { value: 'light', label: 'Light' },
  { value: 'system', label: 'System' },
  { value: 'dark', label: 'Dark' },
];

const REST_DAY_OPTIONS: readonly SegmentedOption<string>[] = [
  { value: 'off', label: 'Off' },
  { value: '0', label: 'Sun' },
  { value: '6', label: 'Sat' },
];

const MILESTONE_PRESETS = [250, 500, 1000] as const;

const STATUS_LABEL: Record<VerificationStatus, string> = {
  unverified: 'Ownership unverified',
  verified: 'Verified',
  sync_error: 'Sync issue',
};

const AVATAR_SIZE = 72;
const RING_STROKE = 3;
const RING_RADIUS = (AVATAR_SIZE - RING_STROKE) / 2;
const RING_CIRC = 2 * Math.PI * RING_RADIUS;

function formatSyncAge(iso: string | undefined, fromCache: boolean): string {
  if (!iso) return 'Public GraphQL (unofficial)';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return fromCache ? 'Cached' : 'Synced';
  const mins = Math.max(0, Math.floor((Date.now() - ms) / 60_000));
  const age =
    mins < 1
      ? 'just now'
      : mins < 60
        ? `${mins}m ago`
        : mins < 1440
          ? `${Math.floor(mins / 60)}h ago`
          : `${Math.floor(mins / 1440)}d ago`;
  return fromCache ? `Cached · ${age}` : `Synced ${age}`;
}

/**
 * Concentric icon well (`better-ui`: outerRadius 10px, 32x32 frame, consistent 1.75 stroke)
 * so every settings row shares a calm, disciplined vertical rhythm.
 */
function IconWell({ children, tint, bg }: { children: ReactNode; tint?: string; bg: string }) {
  return <View style={[styles.iconWell, { backgroundColor: tint ?? bg }]}>{children}</View>;
}

export default function ProfileScreen() {
  const db = useSQLiteContext();
  const theme = useTheme();
  const scheme = useColorSchemePreference();
  const isDark = scheme === 'dark';

  const settings = useSettingsStore((state) => state.settings);
  const status = useSettingsStore((state) => state.status);
  const error = useSettingsStore((state) => state.error);
  const hydrate = useSettingsStore((state) => state.hydrate);
  const save = useSettingsStore((state) => state.save);

  const authUser = useAuthStore((state) => state.user);
  const signOut = useAuthStore((state) => state.signOut);
  const signOutBusy = useAuthStore((state) => state.busy);

  const profile = useDataStore((state) => state.profile);
  const accounts = useDataStore((state) => state.accounts);
  const goals = useDataStore((state) => state.goals);
  const dataStatus = useDataStore((state) => state.status);
  const fromCache = useDataStore((state) => state.fromCache);
  const unsyncedCount = useDataStore((state) => state.unsyncedCount);
  const dataError = useDataStore((state) => state.error);
  const loadData = useDataStore((state) => state.load);
  const retryFailedData = useDataStore((state) => state.retryFailed);
  const discardFailedData = useDataStore((state) => state.discardFailed);
  const updateProfile = useDataStore((state) => state.updateProfile);
  const saveGoals = useDataStore((state) => state.saveGoals);

  const lcSnapshot = useLeetCodeStore((state) => state.snapshot);
  const lcFromCache = useLeetCodeStore((state) => state.fromCache);
  const lcSyncing = useLeetCodeStore((state) => state.syncing);
  const lcError = useLeetCodeStore((state) => state.error);
  const syncLeetCode = useLeetCodeStore((state) => state.sync);

  const lcAccount = accounts.find((account) => account.platform === 'leetcode') ?? null;
  const currentMilestone =
    goals.find((g) => g.platform === 'leetcode' && g.goalType === 'solved_count')?.targetValue ??
    500;

  const [editingProfile, setEditingProfile] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [milestoneDraft, setMilestoneDraft] = useState(currentMilestone);
  const [editError, setEditError] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [focusStats, setFocusStats] = useState({ count: 0, minutes: 0 });

  useEffect(() => {
    if (!authUser) return;
    let cancelled = false;
    void loadRecentFocusSessions(db, authUser.id, 50)
      .then((sessions) => {
        if (cancelled) return;
        const totalSecs = sessions.reduce((acc, s) => acc + s.elapsedSeconds, 0);
        setFocusStats({ count: sessions.length, minutes: Math.round(totalSecs / 60) });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [db, authUser]);

  const persist = (patch: Partial<AppSettings>) => {
    void save(db, patch).catch(() => {
      /* surfaced through store error */
    });
  };

  const toggleTheme = () => {
    hapticTick();
    persist({ themePreference: isDark ? 'light' : 'dark' });
  };

  const handlePullRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        authUser ? loadData(db, authUser.id) : Promise.resolve(),
        authUser && lcAccount
          ? syncLeetCode(db, authUser.id, lcAccount.username)
          : Promise.resolve(),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [authUser, db, lcAccount, loadData, syncLeetCode]);

  const displayName = profile?.displayName ?? authUser?.email?.split('@')[0] ?? 'Climber';
  const initials = useMemo(
    () =>
      displayName
        .split(' ')
        .filter(Boolean)
        .map((part) => part.charAt(0))
        .join('')
        .slice(0, 2)
        .toUpperCase(),
    [displayName],
  );

  const solvedTotal = lcSnapshot?.solved.total ?? null;
  const milestoneRatio =
    solvedTotal !== null
      ? Math.min(1, Math.max(0, solvedTotal / Math.max(1, currentMilestone)))
      : 0;
  const ringOffset = RING_CIRC * (1 - milestoneRatio);
  const remainingToGoal = solvedTotal !== null ? Math.max(0, currentMilestone - solvedTotal) : null;

  const openEditor = () => {
    hapticTick();
    setNameDraft(displayName);
    setMilestoneDraft(currentMilestone);
    setEditError(null);
    setEditingProfile(true);
  };

  const handleSaveProfile = async () => {
    if (!authUser) return;
    const valid = validateDisplayName(nameDraft);
    if (!valid.ok) {
      setEditError(valid.error);
      return;
    }
    setSavingProfile(true);
    setEditError(null);
    try {
      await updateProfile(db, authUser.id, {
        displayName: valid.value,
        dailyGoal: settings.dailyGoal,
        onboardingCompleted: true,
      });
      await saveGoals(db, authUser.id, [
        { platform: 'leetcode', goalType: 'solved_count', targetValue: milestoneDraft },
      ]);
      hapticSuccess();
      setEditingProfile(false);
    } catch (cause) {
      setEditError(cause instanceof Error ? cause.message : 'Could not save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSignOutPress = () => {
    hapticWarning();
    if (unsyncedCount > 0 && !confirmSignOut) {
      setConfirmSignOut(true);
      return;
    }
    void signOut();
  };

  const switchTrack = {
    false: theme.track,
    true: withAlpha(theme.accentBlue, 0.55),
  };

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
          <ThemedText variant="hero">Profile</ThemedText>
          <View style={styles.headerActions}>
            {lcAccount ? (
              <CircleButton
                size={40}
                onPress={() => {
                  if (authUser && !lcSyncing) {
                    hapticTick();
                    void syncLeetCode(db, authUser.id, lcAccount.username);
                  }
                }}
                disabled={lcSyncing}
                accessibilityLabel="Sync LeetCode stats"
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
              onPress={toggleTheme}
              accessibilityLabel={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {isDark ? (
                <Sun size={17} color={theme.strong} strokeWidth={1.75} />
              ) : (
                <Moon size={17} color={theme.strong} strokeWidth={1.75} />
              )}
            </CircleButton>
          </View>
        </View>
      }
    >
      {/* ── Unified Hero Identity + Milestone Ring + Stats Strip ──────── */}
      <Card padded={false} style={styles.heroCard}>
        <View style={styles.heroTop}>
          {/* Sculpted monogram avatar wrapped by live solved-milestone progress ring */}
          <View
            style={styles.avatarRingWrap}
            accessibilityLabel={
              solvedTotal !== null
                ? `${displayName}, ${solvedTotal} of ${currentMilestone} solved`
                : displayName
            }
          >
            <Svg width={AVATAR_SIZE} height={AVATAR_SIZE} style={styles.avatarSvg}>
              <Circle
                cx={AVATAR_SIZE / 2}
                cy={AVATAR_SIZE / 2}
                r={RING_RADIUS}
                stroke={theme.track}
                strokeWidth={RING_STROKE}
                fill="none"
              />
              {milestoneRatio > 0 ? (
                <Circle
                  cx={AVATAR_SIZE / 2}
                  cy={AVATAR_SIZE / 2}
                  r={RING_RADIUS}
                  stroke={
                    solvedTotal !== null && solvedTotal >= currentMilestone
                      ? theme.success
                      : theme.accentBlue
                  }
                  strokeWidth={RING_STROKE}
                  strokeLinecap="round"
                  strokeDasharray={`${RING_CIRC} ${RING_CIRC}`}
                  strokeDashoffset={ringOffset}
                  fill="none"
                  transform={`rotate(-90 ${AVATAR_SIZE / 2} ${AVATAR_SIZE / 2})`}
                />
              ) : null}
            </Svg>
            <View style={[styles.avatarInner, { backgroundColor: theme.track }]}>
              <ThemedText variant="section" style={styles.initialsText}>
                {initials}
              </ThemedText>
            </View>
          </View>

          <View style={styles.identityMeta}>
            <ThemedText variant="title" numberOfLines={1}>
              {displayName}
            </ThemedText>
            <ThemedText variant="small" themeColor="muted" numberOfLines={1}>
              {lcAccount ? `@${lcAccount.username}` : authUser?.email}
            </ThemedText>
            {lcAccount && authUser?.email ? (
              <ThemedText variant="eyebrow" themeColor="textMuted" numberOfLines={1}>
                {authUser.email}
              </ThemedText>
            ) : null}
          </View>

          <Pressable
            onPress={openEditor}
            accessibilityRole="button"
            accessibilityLabel="Edit profile and milestone"
            style={({ pressed }) => [
              styles.editBtn,
              { backgroundColor: theme.track },
              pressed && styles.pressed,
            ]}
          >
            <ThemedText variant="smallBold" themeColor="text">
              Edit
            </ThemedText>
            <Pencil size={12} color={theme.strong} strokeWidth={2} />
          </Pressable>
        </View>

        {/* Expandable inline editor with clean boundary border & preset chips */}
        {editingProfile ? (
          <>
            <Divider />
            <View style={styles.editorSection}>
              <View style={styles.fieldGroup}>
                <ThemedText variant="eyebrow" themeColor="muted">
                  Display name
                </ThemedText>
                <TextInput
                  value={nameDraft}
                  onChangeText={setNameDraft}
                  placeholder="Your name"
                  placeholderTextColor={theme.textMuted}
                  style={[
                    styles.editorInput,
                    {
                      backgroundColor: theme.backgroundSecondary,
                      borderColor: theme.borderStrong,
                      color: theme.text,
                    },
                  ]}
                />
              </View>

              <View style={styles.fieldGroup}>
                <View style={styles.milestoneHead}>
                  <ThemedText variant="eyebrow" themeColor="muted">
                    Solved milestone
                  </ThemedText>
                  <View style={styles.presetChips}>
                    {MILESTONE_PRESETS.map((preset) => {
                      const active = milestoneDraft === preset;
                      return (
                        <Pressable
                          key={preset}
                          onPress={() => {
                            hapticTick();
                            setMilestoneDraft(preset);
                          }}
                          style={[
                            styles.presetChip,
                            { backgroundColor: active ? theme.primaryBg : theme.track },
                          ]}
                        >
                          <ThemedText
                            variant="eyebrow"
                            style={{ color: active ? theme.primaryText : theme.muted }}
                          >
                            {preset}
                          </ThemedText>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                <View style={styles.milestoneStepperRow}>
                  <CircleButton
                    size={34}
                    disabled={milestoneDraft <= 50}
                    onPress={() => {
                      hapticTick();
                      setMilestoneDraft((v) => Math.max(50, v - 50));
                    }}
                    accessibilityLabel="Decrease milestone"
                  >
                    <Minus size={14} color={theme.strong} strokeWidth={2} />
                  </CircleButton>
                  <ThemedText variant="title" style={styles.milestoneNumber}>
                    {milestoneDraft}
                  </ThemedText>
                  <CircleButton
                    size={34}
                    disabled={milestoneDraft >= 5000}
                    onPress={() => {
                      hapticTick();
                      setMilestoneDraft((v) => Math.min(5000, v + 50));
                    }}
                    accessibilityLabel="Increase milestone"
                  >
                    <Plus size={14} color={theme.strong} strokeWidth={2} />
                  </CircleButton>
                </View>
              </View>

              {editError ? (
                <ThemedText variant="small" themeColor="danger">
                  {editError}
                </ThemedText>
              ) : null}

              <View style={styles.editorBtns}>
                <PrimaryButton
                  label="Save changes"
                  busy={savingProfile}
                  onPress={() => void handleSaveProfile()}
                />
                <PrimaryButton
                  label="Cancel"
                  variant="ghost"
                  disabled={savingProfile}
                  onPress={() => setEditingProfile(false)}
                />
              </View>
            </View>
          </>
        ) : null}

        {/* Unified 3-column metrics strip separated by 1px track dividers */}
        <View style={[styles.metricsStrip, { borderTopColor: theme.track }]}>
          <View style={styles.metricCell}>
            {solvedTotal !== null ? (
              <RollingNumber value={solvedTotal} variant="display" />
            ) : (
              <ThemedText variant="display">—</ThemedText>
            )}
            <ThemedText variant="eyebrow" themeColor="muted">
              Solved
            </ThemedText>
          </View>

          <View style={[styles.metricDivider, { backgroundColor: theme.track }]} />

          <View style={styles.metricCell}>
            {lcSnapshot?.contest.rating !== null && lcSnapshot?.contest.rating !== undefined ? (
              <RollingNumber value={lcSnapshot.contest.rating} variant="display" />
            ) : (
              <ThemedText variant="display">—</ThemedText>
            )}
            <ThemedText variant="eyebrow" themeColor="muted">
              Rating
            </ThemedText>
          </View>

          <View style={[styles.metricDivider, { backgroundColor: theme.track }]} />

          <View style={styles.metricCell}>
            {lcSnapshot?.contest.attendedContestsCount !== null &&
            lcSnapshot?.contest.attendedContestsCount !== undefined ? (
              <RollingNumber value={lcSnapshot.contest.attendedContestsCount} variant="display" />
            ) : (
              <ThemedText variant="display">—</ThemedText>
            )}
            <ThemedText variant="eyebrow" themeColor="muted">
              Contests
            </ThemedText>
          </View>
        </View>

        {/* Quiet status footer line inside hero card */}
        {remainingToGoal !== null || focusStats.count > 0 ? (
          <View style={[styles.heroFoot, { borderTopColor: theme.track }]}>
            {remainingToGoal !== null ? (
              <View style={styles.footItem}>
                <Target size={12} color={theme.muted} strokeWidth={1.85} />
                <ThemedText variant="small" themeColor="muted" style={styles.tabular}>
                  {remainingToGoal === 0
                    ? `${currentMilestone} milestone hit`
                    : `${remainingToGoal} to ${currentMilestone}`}
                </ThemedText>
              </View>
            ) : null}
            {focusStats.count > 0 ? (
              <View style={styles.footItem}>
                <Timer size={12} color={theme.muted} strokeWidth={1.85} />
                <ThemedText variant="small" themeColor="muted" style={styles.tabular}>
                  {focusStats.count} focus · {focusStats.minutes}m
                </ThemedText>
              </View>
            ) : null}
          </View>
        ) : null}
      </Card>

      {unsyncedCount > 0 ? (
        <Notice tone="warning">
          <View style={styles.syncWarnRow}>
            <ThemedText variant="small" themeColor="warning" style={styles.flex1}>
              {unsyncedCount} offline change{unsyncedCount === 1 ? '' : 's'} waiting to sync
            </ThemedText>
            <Pressable
              onPress={() => {
                hapticImpact();
                if (authUser) void retryFailedData(db, authUser.id);
              }}
              accessibilityRole="button"
              accessibilityLabel="Retry syncing failed changes"
            >
              <ThemedText variant="smallBold" style={{ color: theme.warning }}>
                Retry
              </ThemedText>
            </Pressable>
          </View>
        </Notice>
      ) : null}

      {dataError && unsyncedCount > 0 ? (
        <Notice tone="error">
          <View style={styles.syncWarnRow}>
            <ThemedText variant="small" themeColor="danger" style={styles.flex1}>
              {dataError}
            </ThemedText>
            <Pressable
              onPress={() => {
                hapticImpact();
                if (authUser) void discardFailedData(db, authUser.id);
              }}
              accessibilityRole="button"
              accessibilityLabel="Discard changes that could not be synced"
            >
              <ThemedText variant="smallBold" style={{ color: theme.danger }}>
                Discard
              </ThemedText>
            </Pressable>
          </View>
        </Notice>
      ) : dataError ? (
        <Notice tone="error">
          <ThemedText variant="small" themeColor="danger">
            {dataError}
          </ThemedText>
        </Notice>
      ) : null}

      {/* ── Connected Platform & Insights ─────────────────────────────── */}
      <View style={styles.section}>
        <SectionHeader
          title="Workspace"
          subtitle={fromCache ? 'Offline — showing saved link' : undefined}
        />
        {dataStatus === 'loading' && !lcAccount ? (
          <LoadingState label="Loading account…" />
        ) : dataStatus === 'error' && !lcAccount ? (
          <ErrorState
            message={dataError ?? 'Your linked account could not be loaded.'}
            onRetry={() => {
              if (authUser) void loadData(db, authUser.id);
            }}
          />
        ) : (
          <Card padded={false}>
            <ListRow
              onPress={() => router.push('/accounts')}
              leading={<PlatformBadge platform="leetcode" size="md" />}
              title={
                <ThemedText variant="heading" numberOfLines={1}>
                  {lcAccount ? `@${lcAccount.username}` : 'Link LeetCode'}
                </ThemedText>
              }
              subtitle={
                <ThemedText variant="small" themeColor="muted">
                  {lcAccount ? STATUS_LABEL[lcAccount.verificationStatus] : 'Connect public stats'}
                </ThemedText>
              }
              trailing={<ChevronRight size={16} color={theme.muted} strokeWidth={1.75} />}
            />
            {lcAccount ? (
              <ListRow
                divider
                onPress={() => {
                  if (authUser && !lcSyncing) {
                    hapticTick();
                    void syncLeetCode(db, authUser.id, lcAccount.username);
                  }
                }}
                leading={
                  <IconWell bg={withAlpha(theme.accentBlue, isDark ? 0.16 : 0.1)}>
                    {lcSyncing ? (
                      <ActivityIndicator size="small" color={theme.accentBlue} />
                    ) : (
                      <RefreshCw size={15} color={theme.accentBlue} strokeWidth={1.9} />
                    )}
                  </IconWell>
                }
                title={<ThemedText variant="heading">Sync public stats</ThemedText>}
                subtitle={
                  <ThemedText variant="small" themeColor={lcError ? 'danger' : 'muted'}>
                    {lcError ?? formatSyncAge(lcSnapshot?.profileFetchedAt, lcFromCache)}
                  </ThemedText>
                }
                trailing={<ChevronRight size={16} color={theme.muted} strokeWidth={1.75} />}
              />
            ) : null}
            <ListRow
              divider
              onPress={() => router.push('/progress')}
              leading={
                <IconWell bg={withAlpha(theme.success, isDark ? 0.16 : 0.1)}>
                  <BarChart3 size={15} color={theme.success} strokeWidth={1.9} />
                </IconWell>
              }
              title={<ThemedText variant="heading">Progress & history</ThemedText>}
              subtitle={
                <ThemedText variant="small" themeColor="muted">
                  Heatmap, rating trend & share card
                </ThemedText>
              }
              trailing={<ChevronRight size={16} color={theme.muted} strokeWidth={1.75} />}
            />
            <ListRow
              divider
              onPress={() => router.push('/account')}
              leading={
                <IconWell bg={theme.track}>
                  <KeyRound size={15} color={theme.strong} strokeWidth={1.9} />
                </IconWell>
              }
              title={<ThemedText variant="heading">Account & security</ThemedText>}
              subtitle={
                <ThemedText variant="small" themeColor="muted">
                  Change email or password · export data · delete account
                </ThemedText>
              }
              trailing={<ChevronRight size={16} color={theme.muted} strokeWidth={1.75} />}
            />
          </Card>
        )}
      </View>

      {/* ── Preferences (consistent 32x32 concentric icon wells) ──────── */}
      <View style={styles.section}>
        <SectionHeader title="Preferences" />
        {status === 'loading' ? (
          <LoadingState label="Loading settings…" />
        ) : status === 'error' ? (
          <ErrorState
            message={error ?? 'Your saved settings could not be read.'}
            onRetry={() => void hydrate(db)}
          />
        ) : (
          <Card padded={false}>
            <View style={styles.blockRow}>
              <View style={styles.blockHeader}>
                <IconWell bg={theme.track}>
                  <Palette size={15} color={theme.strong} strokeWidth={1.85} />
                </IconWell>
                <ThemedText variant="heading">Appearance</ThemedText>
              </View>
              <SegmentedControl
                options={THEME_OPTIONS}
                value={settings.themePreference}
                onChange={(value) => persist({ themePreference: value })}
                accessibilityLabel="Appearance theme"
              />
            </View>

            {isDark ? (
              <ListRow
                divider
                leading={
                  <IconWell bg={theme.track}>
                    <Moon size={15} color={theme.strong} strokeWidth={1.85} />
                  </IconWell>
                }
                title={<ThemedText variant="heading">OLED Midnight</ThemedText>}
                subtitle={
                  <ThemedText variant="small" themeColor="muted">
                    True #000000 canvas in dark mode
                  </ThemedText>
                }
                trailing={
                  <Switch
                    value={settings.oledMode}
                    onValueChange={(value) => {
                      hapticTick();
                      persist({ oledMode: value });
                    }}
                    accessibilityLabel="OLED Midnight theme"
                    trackColor={switchTrack}
                    ios_backgroundColor={theme.track}
                    thumbColor="#FFFFFF"
                  />
                }
              />
            ) : null}

            <ListRow
              divider
              leading={
                <IconWell bg={withAlpha(theme.warning, isDark ? 0.16 : 0.12)}>
                  <Target size={15} color={theme.warning} strokeWidth={1.9} />
                </IconWell>
              }
              title={<ThemedText variant="heading">Daily goal</ThemedText>}
              subtitle={
                <ThemedText variant="small" themeColor="muted">
                  Problems per day
                </ThemedText>
              }
              trailing={
                <View style={styles.stepper}>
                  <CircleButton
                    size={32}
                    disabled={settings.dailyGoal <= 1}
                    onPress={() => {
                      hapticTick();
                      persist({ dailyGoal: Math.max(1, settings.dailyGoal - 1) });
                    }}
                    accessibilityLabel="Decrease daily goal"
                  >
                    <Minus size={14} color={theme.strong} strokeWidth={2} />
                  </CircleButton>
                  <ThemedText variant="subtitle" style={styles.stepperValue}>
                    {settings.dailyGoal}
                  </ThemedText>
                  <CircleButton
                    size={32}
                    disabled={settings.dailyGoal >= 20}
                    onPress={() => {
                      hapticTick();
                      persist({ dailyGoal: Math.min(20, settings.dailyGoal + 1) });
                    }}
                    accessibilityLabel="Increase daily goal"
                  >
                    <Plus size={14} color={theme.strong} strokeWidth={2} />
                  </CircleButton>
                </View>
              }
            />

            <View style={[styles.blockRow, { borderTopWidth: 1, borderTopColor: theme.track }]}>
              <View style={styles.blockHeader}>
                <IconWell bg={withAlpha(theme.accentBlue, isDark ? 0.16 : 0.1)}>
                  <Shield size={15} color={theme.accentBlue} strokeWidth={1.9} />
                </IconWell>
                <View style={styles.flex1}>
                  <ThemedText variant="heading">Weekly rest day</ThemedText>
                  <ThemedText variant="small" themeColor="muted">
                    Protects your streak automatically
                  </ThemedText>
                </View>
              </View>
              <SegmentedControl
                options={REST_DAY_OPTIONS}
                value={settings.restDay === null ? 'off' : String(settings.restDay)}
                onChange={(val) => persist({ restDay: val === 'off' ? null : Number(val) })}
                accessibilityLabel="Weekly rest day for streak protection"
              />
            </View>

            <ListRow
              divider
              leading={
                <IconWell bg={withAlpha(theme.success, isDark ? 0.16 : 0.1)}>
                  <Zap size={15} color={theme.success} strokeWidth={1.9} />
                </IconWell>
              }
              title={<ThemedText variant="heading">Smart daily nudge</ThemedText>}
              subtitle={
                <ThemedText variant="small" themeColor="muted">
                  Goal nudge when unmet · review reminder when due
                </ThemedText>
              }
              trailing={
                <Switch
                  value={settings.smartReminderEnabled}
                  onValueChange={(value) => {
                    hapticTick();
                    persist({ smartReminderEnabled: value });
                    if (!value) {
                      void cancelSmartDailyReminder();
                      void cancelDueReviewReminder();
                    }
                  }}
                  accessibilityLabel="Smart daily nudge"
                  trackColor={switchTrack}
                  ios_backgroundColor={theme.track}
                  thumbColor="#FFFFFF"
                />
              }
            />
          </Card>
        )}
      </View>

      {/* ── Calm Account Sign-Out Row ─────────────────────────────────── */}
      {confirmSignOut ? (
        <Notice tone="warning">
          <ThemedText variant="small" themeColor="warning">
            You have {unsyncedCount} unsynced change{unsyncedCount === 1 ? '' : 's'}. Signing out
            discards them and clears cached server data from this device.
          </ThemedText>
          <View style={styles.signOutConfirmRow}>
            <Pressable onPress={() => void signOut()} accessibilityRole="button">
              <ThemedText variant="smallBold" themeColor="danger">
                Sign out anyway
              </ThemedText>
            </Pressable>
            <Pressable onPress={() => setConfirmSignOut(false)} accessibilityRole="button">
              <ThemedText variant="smallBold" themeColor="muted">
                Cancel
              </ThemedText>
            </Pressable>
          </View>
        </Notice>
      ) : null}

      <Card padded={false}>
        <ListRow
          onPress={handleSignOutPress}
          disabled={signOutBusy}
          leading={
            <IconWell bg={withAlpha(theme.danger, isDark ? 0.16 : 0.1)}>
              {signOutBusy ? (
                <ActivityIndicator size="small" color={theme.danger} />
              ) : (
                <LogOut size={15} color={theme.danger} strokeWidth={1.9} />
              )}
            </IconWell>
          }
          title={
            <ThemedText variant="heading" style={{ color: theme.danger }}>
              Sign out
            </ThemedText>
          }
          trailing={<ChevronRight size={16} color={theme.muted} strokeWidth={1.75} />}
        />
      </Card>

      <ThemedText variant="eyebrow" themeColor="textMuted" style={styles.version}>
        CodeClimb · v{APP_VERSION} · Offline-first
      </ThemedText>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 8,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  heroCard: {
    overflow: 'hidden',
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 18,
  },
  avatarRingWrap: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarSvg: {
    position: 'absolute',
  },
  avatarInner: {
    width: AVATAR_SIZE - 12,
    height: AVATAR_SIZE - 12,
    borderRadius: (AVATAR_SIZE - 12) / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initialsText: {
    letterSpacing: -0.4,
  },
  identityMeta: {
    flex: 1,
    gap: 2,
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 7,
    paddingLeft: 13,
    paddingRight: 11, // optical alignment: 2px less on icon side
    borderRadius: Radius.pill,
  },
  editorSection: {
    padding: 18,
    gap: 14,
  },
  fieldGroup: {
    gap: 8,
  },
  editorInput: {
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontFamily: Fonts.regular,
    fontSize: 15,
  },
  milestoneHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  presetChips: {
    flexDirection: 'row',
    gap: 6,
  },
  presetChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.pill,
  },
  milestoneStepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 2,
  },
  milestoneNumber: {
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.5,
  },
  editorBtns: {
    gap: 8,
    paddingTop: 2,
  },
  metricsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: 1,
    paddingVertical: 14,
  },
  metricCell: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  metricDivider: {
    width: 1,
    height: 28,
  },
  heroFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    paddingHorizontal: 18,
    paddingVertical: 10,
    gap: 10,
  },
  footItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  tabular: {
    fontVariant: ['tabular-nums'],
  },
  iconWell: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  syncWarnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  flex1: {
    flex: 1,
  },
  section: {
    gap: 10,
  },
  blockRow: {
    padding: 16,
    gap: 12,
  },
  blockHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stepperValue: {
    minWidth: 24,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  signOutConfirmRow: {
    flexDirection: 'row',
    gap: 16,
    marginTop: 8,
  },
  version: {
    textAlign: 'center',
    marginTop: 2,
  },
  pressed: {
    opacity: 0.65,
  },
});
