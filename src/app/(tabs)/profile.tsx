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
import { ActivityIndicator, Pressable, StyleSheet, Switch, View } from 'react-native';

import { CircleButton } from '@/components/circle-button';
import { PrimaryButton } from '@/components/form-fields';
import { ListRow } from '@/components/list-row';
import { PlatformBadge } from '@/components/platform-badge';
import { ScreenContainer } from '@/components/screen-container';
import { SectionHeader } from '@/components/section-header';
import { ErrorState, LoadingState, Notice } from '@/components/states';
import { Card } from '@/components/surface';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, withAlpha } from '@/constants/theme';
import { useColorSchemePreference, useTheme } from '@/hooks/use-theme';
import { useAuthStore } from '@/store/auth';
import { useDataStore } from '@/store/data';
import { useLeetCodeStore } from '@/store/leetcode';
import { useSettingsStore } from '@/store/settings';
import type { AppSettings, VerificationStatus } from '@/types';

const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';

const STATUS_LABEL: Record<VerificationStatus, string> = {
  unverified: 'Ownership unverified',
  verified: 'Verified',
  sync_error: 'Sync issue',
};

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
  const dataStatus = useDataStore((state) => state.status);
  const fromCache = useDataStore((state) => state.fromCache);
  const unsyncedCount = useDataStore((state) => state.unsyncedCount);
  const dataError = useDataStore((state) => state.error);
  const loadData = useDataStore((state) => state.load);

  const lcSnapshot = useLeetCodeStore((state) => state.snapshot);
  const lcSyncing = useLeetCodeStore((state) => state.syncing);
  const lcError = useLeetCodeStore((state) => state.error);
  const syncLeetCode = useLeetCodeStore((state) => state.sync);

  const lcAccount = accounts.find((account) => account.platform === 'leetcode') ?? null;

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
      {/* ── Identity card (mirrors Profile reference card) ───────────── */}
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
          onPress={() => router.push('/accounts')}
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

      {/* ── 3-column stat tiles (exact match to Profile reference!) ──── */}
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
          <ThemedText variant="small" themeColor="warning">
            {unsyncedCount} change{unsyncedCount === 1 ? '' : 's'} waiting to sync
          </ThemedText>
        </Notice>
      ) : null}

      {dataError ? (
        <Notice tone="error">
          <ThemedText variant="small" themeColor="danger">
            {dataError}
          </ThemedText>
        </Notice>
      ) : null}

      {/* ── Workspace / LeetCode section ─────────────────────────────── */}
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
                    {lcError ?? 'Public GraphQL (unofficial)'}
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

      {/* ── Preferences section ──────────────────────────────────────── */}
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
            <ListRow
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
              onPress={toggleTheme}
              leading={
                isDark ? (
                  <Moon size={16} color={theme.strong} strokeWidth={1.75} />
                ) : (
                  <Sun size={16} color={theme.strong} strokeWidth={1.75} />
                )
              }
              title={<ThemedText variant="heading">Appearance</ThemedText>}
              trailing={
                <ThemedText variant="smallBold" themeColor="muted">
                  {isDark ? 'Dark' : 'Light'}
                </ThemedText>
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

      <PrimaryButton
        label="Sign out"
        variant="danger"
        busy={signOutBusy}
        onPress={() => {
          void signOut();
        }}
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
    gap: Spacing.two,
    paddingTop: Spacing.two,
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
  section: {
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
  version: {
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.7,
  },
});
