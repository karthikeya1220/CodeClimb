import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import {
  BarChart3,
  Bell,
  ChevronRight,
  Minus,
  Moon,
  Plus,
  RefreshCw,
  Sun,
  User,
} from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, TextInput, View } from 'react-native';

import { CircleButton } from '@/components/circle-button';
import { PrimaryButton } from '@/components/form-fields';
import { ListRow } from '@/components/list-row';
import { PlatformBadge } from '@/components/platform-badge';
import { ScreenContainer } from '@/components/screen-container';
import { SectionHeader } from '@/components/section-header';
import { SegmentedControl, type SegmentedOption } from '@/components/segmented-control';
import { ErrorState, LoadingState, Notice } from '@/components/states';
import { Card } from '@/components/surface';
import { ThemedText } from '@/components/themed-text';
import { Fonts, Radius, withAlpha } from '@/constants/theme';
import { useColorSchemePreference, useTheme } from '@/hooks/use-theme';
import { validateDisplayName } from '@/lib/validation';
import { useAuthStore } from '@/store/auth';
import { useDataStore } from '@/store/data';
import { useLeetCodeStore } from '@/store/leetcode';
import { useSettingsStore } from '@/store/settings';
import type { AppSettings, ThemePreference, VerificationStatus } from '@/types';

const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';

const THEME_OPTIONS: readonly SegmentedOption<ThemePreference>[] = [
  { value: 'light', label: 'Light' },
  { value: 'system', label: 'System' },
  { value: 'dark', label: 'Dark' },
];

const STATUS_LABEL: Record<VerificationStatus, string> = {
  unverified: 'Ownership unverified',
  verified: 'Verified',
  sync_error: 'Sync issue',
};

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
  const flushData = useDataStore((state) => state.flush);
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

  const persist = (patch: Partial<AppSettings>) => {
    void save(db, patch).catch(() => {
      /* surfaced through store error */
    });
  };

  const toggleTheme = () => {
    persist({ themePreference: isDark ? 'light' : 'dark' });
  };

  const displayName = profile?.displayName ?? authUser?.email?.split('@')[0] ?? 'Climber';
  const initials = displayName
    .split(' ')
    .map((part) => part.charAt(0))
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const openEditor = () => {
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
      setEditingProfile(false);
    } catch (cause) {
      setEditError(cause instanceof Error ? cause.message : 'Could not save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSignOutPress = () => {
    if (unsyncedCount > 0 && !confirmSignOut) {
      setConfirmSignOut(true);
      return;
    }
    void signOut();
  };

  return (
    <ScreenContainer
      tabBarSpace
      header={
        <View style={styles.header}>
          <ThemedText variant="hero">Profile</ThemedText>
          <View style={styles.headerActions}>
            <CircleButton
              size={40}
              onPress={() => router.push('/accounts')}
              accessibilityLabel="Manage LeetCode account"
            >
              <User size={17} color={theme.strong} strokeWidth={1.75} />
            </CircleButton>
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
      {/* Identity card */}
      <Card style={styles.identityCard}>
        <View style={[styles.avatar, { backgroundColor: theme.track }]}>
          <ThemedText variant="subtitle">{initials}</ThemedText>
        </View>
        <View style={styles.identityText}>
          <ThemedText variant="subtitle" numberOfLines={1}>
            {displayName}
          </ThemedText>
          <ThemedText variant="small" themeColor="muted" numberOfLines={1}>
            {authUser?.email}
          </ThemedText>
        </View>
        <Pressable
          onPress={openEditor}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.editPill,
            { backgroundColor: theme.primaryBg },
            pressed && styles.pressed,
          ]}
        >
          <ThemedText variant="smallBold" style={{ color: theme.primaryText }}>
            Edit
          </ThemedText>
        </Pressable>
      </Card>

      {/* Inline Profile & Milestone Editor */}
      {editingProfile ? (
        <Card style={styles.editorCard}>
          <ThemedText variant="heading">Edit profile & milestone</ThemedText>
          <TextInput
            value={nameDraft}
            onChangeText={setNameDraft}
            placeholder="Display name"
            placeholderTextColor={theme.muted}
            style={[styles.editorInput, { backgroundColor: theme.track, color: theme.text }]}
          />
          <View style={styles.milestoneRow}>
            <ThemedText variant="small" themeColor="muted">
              Solved milestone
            </ThemedText>
            <View style={styles.stepper}>
              <CircleButton
                size={32}
                disabled={milestoneDraft <= 50}
                onPress={() => setMilestoneDraft((v) => Math.max(50, v - 50))}
                accessibilityLabel="Decrease milestone"
              >
                <Minus size={14} color={theme.strong} strokeWidth={2} />
              </CircleButton>
              <ThemedText variant="subtitle" style={styles.milestoneVal}>
                {milestoneDraft}
              </ThemedText>
              <CircleButton
                size={32}
                disabled={milestoneDraft >= 5000}
                onPress={() => setMilestoneDraft((v) => Math.min(5000, v + 50))}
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
          <View style={styles.editorActions}>
            <PrimaryButton
              label="Save"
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
        </Card>
      ) : null}

      {/* 3-column stat tiles */}
      <View style={styles.tileGrid}>
        <Card style={styles.tile}>
          <ThemedText variant="display">{lcSnapshot ? lcSnapshot.solved.total : '—'}</ThemedText>
          <ThemedText variant="eyebrow" themeColor="muted">
            Solved
          </ThemedText>
        </Card>
        <Card style={styles.tile}>
          <ThemedText variant="display">
            {lcSnapshot?.contest.rating !== null && lcSnapshot?.contest.rating !== undefined
              ? lcSnapshot.contest.rating
              : '—'}
          </ThemedText>
          <ThemedText variant="eyebrow" themeColor="muted">
            Rating
          </ThemedText>
        </Card>
        <Card style={styles.tile}>
          <ThemedText variant="display">
            {lcSnapshot?.contest.attendedContestsCount !== null &&
            lcSnapshot?.contest.attendedContestsCount !== undefined
              ? lcSnapshot.contest.attendedContestsCount
              : '—'}
          </ThemedText>
          <ThemedText variant="eyebrow" themeColor="muted">
            Contests
          </ThemedText>
        </Card>
      </View>

      {unsyncedCount > 0 ? (
        <Notice tone="warning">
          <View style={styles.syncWarnRow}>
            <ThemedText variant="small" themeColor="warning" style={styles.flex1}>
              {unsyncedCount} offline change{unsyncedCount === 1 ? '' : 's'} waiting to sync
            </ThemedText>
            <Pressable
              onPress={() => {
                if (authUser) void flushData(db, authUser.id);
              }}
              accessibilityRole="button"
            >
              <ThemedText variant="smallBold" style={{ color: theme.warning }}>
                Retry
              </ThemedText>
            </Pressable>
          </View>
        </Notice>
      ) : null}

      {dataError ? (
        <Notice tone="error">
          <ThemedText variant="small" themeColor="danger">
            {dataError}
          </ThemedText>
        </Notice>
      ) : null}

      {/* Workspace section */}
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
                  {lcAccount ? `@${lcAccount.username}` : 'Link account'}
                </ThemedText>
              }
              subtitle={
                <ThemedText variant="small" themeColor="muted">
                  {lcAccount ? STATUS_LABEL[lcAccount.verificationStatus] : 'Not connected'}
                </ThemedText>
              }
              trailing={<ChevronRight size={15} color={theme.muted} strokeWidth={1.75} />}
            />
            {lcAccount ? (
              <ListRow
                divider
                onPress={() => {
                  if (authUser && !lcSyncing)
                    void syncLeetCode(db, authUser.id, lcAccount.username);
                }}
                leading={
                  lcSyncing ? (
                    <ActivityIndicator size="small" color={theme.strong} />
                  ) : (
                    <RefreshCw size={16} color={theme.strong} strokeWidth={1.75} />
                  )
                }
                title={<ThemedText variant="heading">Sync public stats</ThemedText>}
                subtitle={
                  <ThemedText variant="small" themeColor={lcError ? 'danger' : 'muted'}>
                    {lcError ?? formatSyncAge(lcSnapshot?.profileFetchedAt, lcFromCache)}
                  </ThemedText>
                }
                trailing={<ChevronRight size={15} color={theme.muted} strokeWidth={1.75} />}
              />
            ) : null}
            <ListRow
              divider
              onPress={() => router.push('/progress')}
              leading={<BarChart3 size={16} color={theme.strong} strokeWidth={1.75} />}
              title={<ThemedText variant="heading">Progress & history</ThemedText>}
              trailing={<ChevronRight size={15} color={theme.muted} strokeWidth={1.75} />}
            />
          </Card>
        )}
      </View>

      {/* Preferences section */}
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
            <View style={styles.themeBlock}>
              <ThemedText variant="heading">Appearance</ThemedText>
              <SegmentedControl
                options={THEME_OPTIONS}
                value={settings.themePreference}
                onChange={(value) => persist({ themePreference: value })}
                accessibilityLabel="Appearance theme"
              />
            </View>
            <ListRow
              divider
              leading={<Bell size={16} color={theme.strong} strokeWidth={1.75} />}
              title={<ThemedText variant="heading">Practice reminder</ThemedText>}
              trailing={
                <Switch
                  value={settings.remindUpsolve}
                  onValueChange={(value) => persist({ remindUpsolve: value })}
                  accessibilityLabel="Practice reminder"
                  trackColor={{
                    false: theme.track,
                    true: withAlpha(theme.accentBlue, 0.55),
                  }}
                  ios_backgroundColor={theme.track}
                  thumbColor="#FFFFFF"
                />
              }
            />
            <ListRow
              divider
              title={<ThemedText variant="heading">Daily goal</ThemedText>}
              trailing={
                <View style={styles.stepper}>
                  <CircleButton
                    size={32}
                    disabled={settings.dailyGoal <= 1}
                    onPress={() => persist({ dailyGoal: Math.max(1, settings.dailyGoal - 1) })}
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
                    onPress={() => persist({ dailyGoal: Math.min(20, settings.dailyGoal + 1) })}
                    accessibilityLabel="Increase daily goal"
                  >
                    <Plus size={14} color={theme.strong} strokeWidth={2} />
                  </CircleButton>
                </View>
              }
            />
          </Card>
        )}
      </View>

      {confirmSignOut ? (
        <Notice tone="warning">
          <ThemedText variant="small" themeColor="warning">
            You have {unsyncedCount} unsynced change{unsyncedCount === 1 ? '' : 's'}. Sign out
            anyway? They stay saved locally for your next login.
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

      <PrimaryButton
        label="Sign out"
        variant="danger"
        busy={signOutBusy}
        onPress={handleSignOutPress}
      />

      <ThemedText variant="eyebrow" themeColor="muted" style={styles.version}>
        CodeClimb · v{APP_VERSION}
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
  identityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  identityText: {
    flex: 1,
    gap: 2,
  },
  editPill: {
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: Radius.pill,
  },
  editorCard: {
    gap: 12,
  },
  editorInput: {
    borderRadius: Radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: Fonts.regular,
    fontSize: 15,
  },
  milestoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  milestoneVal: {
    minWidth: 50,
    textAlign: 'center',
  },
  editorActions: {
    gap: 8,
  },
  tileGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  tile: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingVertical: 14,
    paddingHorizontal: 8,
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
  themeBlock: {
    padding: 16,
    gap: 10,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stepperValue: {
    minWidth: 22,
    textAlign: 'center',
  },
  signOutConfirmRow: {
    flexDirection: 'row',
    gap: 16,
    marginTop: 8,
  },
  version: {
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.7,
  },
});
