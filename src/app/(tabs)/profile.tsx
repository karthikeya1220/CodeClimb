import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Minus, Plus } from 'lucide-react-native';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { CodeChefCard } from '@/components/codechef-card';
import { CodeforcesCard } from '@/components/codeforces-card';
import { LeetCodeCard } from '@/components/leetcode-card';
import { PlatformBadge } from '@/components/platform-badge';
import { PrimaryButton } from '@/components/form-fields';
import { ScreenContainer } from '@/components/screen-container';
import { SectionHeader } from '@/components/section-header';
import { StatCard } from '@/components/stat-card';
import { ErrorState, LoadingState } from '@/components/states';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, withAlpha } from '@/constants/theme';
import { PROFILE_FIXTURE } from '@/fixtures/profile';
import { useTheme } from '@/hooks/use-theme';
import { useAuthStore } from '@/store/auth';
import { useDataStore } from '@/store/data';
import { useSettingsStore } from '@/store/settings';
import type { AppSettings, ThemePreference, VerificationStatus } from '@/types';

const THEME_OPTIONS: readonly { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
];

const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';

const STATUS_DOT: Record<VerificationStatus, 'muted' | 'good' | 'bad'> = {
  unverified: 'muted',
  verified: 'good',
  sync_error: 'bad',
};

export default function ProfileScreen() {
  const db = useSQLiteContext();
  const theme = useTheme();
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

  const card = { backgroundColor: theme.backgroundElement, borderColor: theme.border };

  const persist = (patch: Partial<AppSettings>) => {
    void save(db, patch).catch(() => {
      /* the failure is surfaced through the store's error state */
    });
  };

  const displayName = profile?.displayName ?? authUser?.email?.split('@')[0] ?? 'Climber';
  const initials = displayName
    .split(' ')
    .map((part) => part.charAt(0))
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const memberSince = profile?.createdAt
    ? new Date(profile.createdAt).toLocaleDateString(undefined, {
        month: 'short',
        year: 'numeric',
      })
    : null;

  return (
    <ScreenContainer
      title="Profile"
      subtitle={fromCache ? 'Offline — showing saved data' : 'Your CodeClimb account'}
    >
      <View style={[styles.identity, card]}>
        <View style={[styles.avatar, { backgroundColor: withAlpha(theme.accent, 0.18) }]}>
          <ThemedText variant="heading" style={{ color: theme.accent }}>
            {initials}
          </ThemedText>
        </View>
        <View style={styles.identityText}>
          <ThemedText variant="subtitle">{displayName}</ThemedText>
          <ThemedText variant="small" themeColor="textSecondary" numberOfLines={1}>
            {authUser?.email}
            {memberSince ? ` · since ${memberSince}` : ''}
          </ThemedText>
        </View>
      </View>

      {unsyncedCount > 0 ? (
        <View
          style={[
            styles.banner,
            { backgroundColor: withAlpha(theme.warning, 0.14), borderColor: theme.warning },
          ]}
        >
          <ThemedText variant="small" style={{ color: theme.warning }}>
            {unsyncedCount} change{unsyncedCount === 1 ? '' : 's'} waiting to sync
          </ThemedText>
        </View>
      ) : null}

      {dataError ? (
        <View
          style={[
            styles.banner,
            { backgroundColor: withAlpha(theme.danger, 0.14), borderColor: theme.danger },
          ]}
          accessibilityRole="alert"
        >
          <ThemedText variant="small" style={{ color: theme.danger }}>
            {dataError}
          </ThemedText>
        </View>
      ) : null}

      <View style={styles.section}>
        <SectionHeader
          title="Codeforces (live)"
          subtitle="Fetched from the official Codeforces API · ownership unverified"
        />
        <CodeforcesCard />
      </View>

      <View style={styles.section}>
        <SectionHeader
          title="LeetCode (live)"
          subtitle="Public GraphQL (unofficial) · ownership unverified"
        />
        <LeetCodeCard />
      </View>

      <View style={styles.section}>
        <SectionHeader
          title="CodeChef"
          subtitle="Manual entry (no public unauthenticated JSON API) · ownership unverified"
        />
        <CodeChefCard />
      </View>

      <PrimaryButton
        label="View skill analytics"
        variant="ghost"
        onPress={() => router.push('/analytics')}
      />

      <View style={styles.section}>
        <SectionHeader
          title="Overview (sample data)"
          subtitle="Placeholder until all judges sync"
        />
        <View style={styles.statRow}>
          <StatCard
            label="Total solved"
            value={String(PROFILE_FIXTURE.totalSolved)}
            hint="Sample data"
          />
          <StatCard
            label="Best streak"
            value={`${PROFILE_FIXTURE.longestStreak}d`}
            hint="Sample data"
            iconColor={theme.warning}
          />
        </View>
      </View>

      <View style={styles.section}>
        <SectionHeader
          title="Platform accounts"
          subtitle={
            fromCache ? 'Offline — showing saved links' : 'Usernames linked to your profile'
          }
        />
        {dataStatus === 'loading' && accounts.length === 0 ? (
          <LoadingState label="Loading accounts…" />
        ) : dataStatus === 'error' && accounts.length === 0 ? (
          <ErrorState
            message={dataError ?? 'Your linked accounts could not be loaded.'}
            onRetry={() => {
              if (authUser) {
                void loadData(db, authUser.id);
              }
            }}
          />
        ) : (
          <View style={styles.list}>
            {accounts.length === 0 ? (
              <ThemedText variant="small" themeColor="textMuted">
                No platforms linked yet.
              </ThemedText>
            ) : (
              accounts.map((account) => (
                <View key={account.id} style={[styles.row, card]}>
                  <PlatformBadge platform={account.platform} />
                  <View style={styles.rowEnd}>
                    <View style={styles.statusRow}>
                      <View
                        style={[
                          styles.statusDot,
                          {
                            backgroundColor:
                              STATUS_DOT[account.verificationStatus] === 'good'
                                ? theme.success
                                : STATUS_DOT[account.verificationStatus] === 'bad'
                                  ? theme.danger
                                  : theme.textMuted,
                          },
                        ]}
                      />
                      <ThemedText variant="small" themeColor="textMuted">
                        @{account.username}
                      </ThemedText>
                    </View>
                    <ThemedText variant="small" themeColor="textMuted">
                      {account.verificationStatus === 'verified'
                        ? 'Verified'
                        : account.verificationStatus === 'sync_error'
                          ? 'Sync issue'
                          : 'Unverified'}
                    </ThemedText>
                  </View>
                </View>
              ))
            )}
            <PrimaryButton
              label="Manage accounts"
              variant="ghost"
              onPress={() => router.push('/accounts')}
            />
          </View>
        )}
      </View>

      <View style={styles.section}>
        <SectionHeader title="Settings" subtitle="Saved to the local database" />
        {status === 'loading' ? (
          <LoadingState label="Loading settings…" />
        ) : status === 'error' ? (
          <ErrorState
            message={error ?? 'Your saved settings could not be read.'}
            onRetry={() => void hydrate(db)}
          />
        ) : (
          <View style={styles.list}>
            <View style={[styles.settingRow, card]}>
              <View style={styles.settingText}>
                <ThemedText variant="heading">Appearance</ThemedText>
                <ThemedText variant="small" themeColor="textSecondary">
                  Dark is the default
                </ThemedText>
              </View>
              <View style={[styles.segment, { backgroundColor: theme.backgroundSelected }]}>
                {THEME_OPTIONS.map((option) => {
                  const selected = settings.themePreference === option.value;
                  return (
                    <Pressable
                      key={option.value}
                      onPress={() => persist({ themePreference: option.value })}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      style={({ pressed }) => [
                        styles.segmentItem,
                        selected && { backgroundColor: theme.backgroundElement },
                        pressed && styles.pressed,
                      ]}
                    >
                      <ThemedText
                        variant="smallBold"
                        style={{ color: selected ? theme.text : theme.textSecondary }}
                      >
                        {option.label}
                      </ThemedText>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={[styles.settingRow, card]}>
              <View style={styles.settingText}>
                <ThemedText variant="heading">Daily goal</ThemedText>
                <ThemedText variant="small" themeColor="textSecondary">
                  Problems per day
                </ThemedText>
              </View>
              <View style={styles.stepper}>
                <StepperButton
                  label="Decrease daily goal"
                  icon={<Minus size={16} color={theme.text} strokeWidth={2.5} />}
                  disabled={settings.dailyGoal <= 1}
                  onPress={() => persist({ dailyGoal: Math.max(1, settings.dailyGoal - 1) })}
                />
                <ThemedText variant="heading" style={styles.stepperValue}>
                  {settings.dailyGoal}
                </ThemedText>
                <StepperButton
                  label="Increase daily goal"
                  icon={<Plus size={16} color={theme.text} strokeWidth={2.5} />}
                  disabled={settings.dailyGoal >= 20}
                  onPress={() => persist({ dailyGoal: Math.min(20, settings.dailyGoal + 1) })}
                />
              </View>
            </View>

            <View style={[styles.settingRow, card]}>
              <View style={styles.settingText}>
                <ThemedText variant="heading">Upsolve reminder</ThemedText>
                <ThemedText variant="small" themeColor="textSecondary">
                  Nudge me when reviews are due
                </ThemedText>
              </View>
              <Switch
                value={settings.remindUpsolve}
                onValueChange={(value) => persist({ remindUpsolve: value })}
                trackColor={{ false: theme.backgroundSelected, true: withAlpha(theme.accent, 0.6) }}
                thumbColor={settings.remindUpsolve ? theme.accent : theme.textMuted}
              />
            </View>

            {error ? (
              <ThemedText variant="small" themeColor="danger">
                {error}
              </ThemedText>
            ) : null}
          </View>
        )}
      </View>

      <View style={styles.section}>
        <PrimaryButton
          label="Sign out"
          variant="danger"
          busy={signOutBusy}
          onPress={() => {
            // The root auth gate redirects to sign-in once the session clears.
            void signOut();
          }}
        />
      </View>

      <View style={styles.section}>
        <SectionHeader title="About" />
        <View style={[styles.about, card]}>
          <ThemedText variant="small" themeColor="textSecondary">
            CodeClimb
          </ThemedText>
          <ThemedText variant="smallBold">v{APP_VERSION}</ThemedText>
        </View>
        <ThemedText variant="small" themeColor="textMuted">
          Revisions and settings are stored on this device; your profile syncs to your account when
          online.
        </ThemedText>
      </View>
    </ScreenContainer>
  );
}

function StepperButton({
  label,
  icon,
  disabled,
  onPress,
}: {
  label: string;
  icon: React.ReactNode;
  disabled: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.stepperButton,
        { backgroundColor: theme.backgroundSelected, opacity: disabled ? 0.4 : 1 },
        pressed && styles.pressed,
      ]}
    >
      {icon}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  identity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.lg,
    padding: Spacing.three,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  identityText: {
    flex: 1,
    gap: Spacing.half,
  },
  banner: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.md,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    alignItems: 'center',
  },
  statRow: {
    flexDirection: 'row',
    gap: Spacing.three,
  },
  section: {
    gap: Spacing.three,
  },
  list: {
    gap: Spacing.two,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.md,
    padding: Spacing.three,
  },
  rowEnd: {
    alignItems: 'flex-end',
    gap: Spacing.one,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.md,
    padding: Spacing.three,
  },
  settingText: {
    flex: 1,
    gap: 2,
  },
  segment: {
    flexDirection: 'row',
    borderRadius: Radius.pill,
    padding: Spacing.half,
    gap: Spacing.half,
  },
  segmentItem: {
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.two,
    borderRadius: Radius.pill,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  stepperButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperValue: {
    minWidth: 24,
    textAlign: 'center',
  },
  about: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.md,
    padding: Spacing.three,
  },
  pressed: {
    opacity: 0.7,
  },
});
