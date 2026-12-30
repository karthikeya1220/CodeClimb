import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { BarChart3, ChevronRight, Minus, Plus } from 'lucide-react-native';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { CodeChefCard } from '@/components/codechef-card';
import { CodeforcesCard } from '@/components/codeforces-card';
import { LeetCodeCard } from '@/components/leetcode-card';
import { ListRow } from '@/components/list-row';
import { PlatformBadge } from '@/components/platform-badge';
import { PrimaryButton } from '@/components/form-fields';
import { ScreenContainer } from '@/components/screen-container';
import { SectionHeader } from '@/components/section-header';
import { StatCard } from '@/components/stat-card';
import { Card } from '@/components/surface';
import { ErrorState, LoadingState, Notice } from '@/components/states';
import { ThemedText } from '@/components/themed-text';
import { Hairline, Radius, Shadow, Spacing, withAlpha } from '@/constants/theme';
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

const STATUS_LABEL: Record<VerificationStatus, string> = {
  unverified: 'Unverified',
  verified: 'Verified',
  sync_error: 'Sync issue',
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
      tabBarSpace
    >
      {/* ── Identity ──────────────────────────────────────────────────── */}
      <Card tone="highlight">
        <View style={styles.identity}>
          <View style={[styles.avatar, { backgroundColor: withAlpha(theme.accent, 0.1) }]}>
            <ThemedText variant="subtitle" style={{ color: theme.accent }}>
              {initials}
            </ThemedText>
          </View>
          <View style={styles.identityText}>
            <ThemedText variant="subtitle" numberOfLines={1}>
              {displayName}
            </ThemedText>
            <ThemedText variant="small" themeColor="textSecondary" numberOfLines={1}>
              {authUser?.email}
            </ThemedText>
            {memberSince ? (
              <ThemedText variant="small" themeColor="textMuted" numberOfLines={1}>
                Member since {memberSince}
              </ThemedText>
            ) : null}
          </View>
        </View>
      </Card>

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

      {/* ── Platform sync surfaces ────────────────────────────────────── */}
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

      {/* ── Analytics entry ───────────────────────────────────────────── */}
      <View style={styles.section}>
        <SectionHeader title="Insights" subtitle="Estimates derived from your own synced history" />
        <Card padded={false}>
          <ListRow
            onPress={() => router.push('/analytics')}
            accessibilityLabel="View skill analytics"
            leading={<BarChart3 size={18} color={theme.textSecondary} strokeWidth={1.75} />}
            title={<ThemedText variant="heading">Skill analytics</ThemedText>}
            subtitle={
              <ThemedText variant="small" themeColor="textSecondary" numberOfLines={2}>
                Topic strength, activity and difficulty progression
              </ThemedText>
            }
            trailing={<ChevronRight size={16} color={theme.textMuted} strokeWidth={2} />}
          />
        </Card>
      </View>

      {/* ── Overview (sample) ─────────────────────────────────────────── */}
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

      {/* ── Linked accounts ───────────────────────────────────────────── */}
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
          <>
            {accounts.length === 0 ? (
              <ThemedText variant="small" themeColor="textMuted">
                No platforms linked yet.
              </ThemedText>
            ) : (
              <Card padded={false}>
                {accounts.map((account) => {
                  const statusTone = STATUS_DOT[account.verificationStatus];
                  return (
                    <ListRow
                      key={account.id}
                      onPress={() => router.push('/accounts')}
                      accessibilityLabel={`${account.platform} account @${account.username}, ${STATUS_LABEL[account.verificationStatus]}. Manage accounts.`}
                      leading={<PlatformBadge platform={account.platform} size="md" />}
                      title={
                        <ThemedText variant="heading" numberOfLines={1}>
                          @{account.username}
                        </ThemedText>
                      }
                      subtitle={
                        <View style={styles.statusRow}>
                          <View
                            style={[
                              styles.statusDot,
                              {
                                backgroundColor:
                                  statusTone === 'good'
                                    ? theme.success
                                    : statusTone === 'bad'
                                      ? theme.danger
                                      : theme.textMuted,
                              },
                            ]}
                          />
                          <ThemedText variant="small" themeColor="textMuted">
                            {STATUS_LABEL[account.verificationStatus]}
                          </ThemedText>
                        </View>
                      }
                      trailing={<ChevronRight size={16} color={theme.textMuted} strokeWidth={2} />}
                    />
                  );
                })}
              </Card>
            )}
            <PrimaryButton
              label="Manage accounts"
              variant="ghost"
              onPress={() => router.push('/accounts')}
            />
          </>
        )}
      </View>

      {/* ── Settings ──────────────────────────────────────────────────── */}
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
          <>
            <Card padded={false}>
              <SettingRow
                stacked
                title="Appearance"
                subtitle="Light is the default"
                control={
                  <View style={[styles.segment, { backgroundColor: theme.backgroundSelected }]}>
                    {THEME_OPTIONS.map((option) => {
                      const selected = settings.themePreference === option.value;
                      return (
                        <Pressable
                          key={option.value}
                          onPress={() => persist({ themePreference: option.value })}
                          accessibilityRole="button"
                          accessibilityLabel={`Appearance ${option.label}`}
                          accessibilityState={{ selected }}
                          style={({ pressed }) => [
                            styles.segmentItem,
                            selected && [
                              styles.segmentSelected,
                              {
                                backgroundColor: theme.backgroundElement,
                                borderColor: theme.border,
                                borderWidth: Hairline,
                              },
                            ],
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
                }
              />

              <SettingRow
                divider
                title="Daily goal"
                subtitle="Problems per day"
                control={
                  <View style={styles.stepper}>
                    <StepperButton
                      label="Decrease daily goal"
                      icon={<Minus size={15} color={theme.text} strokeWidth={2.5} />}
                      disabled={settings.dailyGoal <= 1}
                      onPress={() => persist({ dailyGoal: Math.max(1, settings.dailyGoal - 1) })}
                    />
                    <ThemedText variant="subtitle" style={styles.stepperValue}>
                      {settings.dailyGoal}
                    </ThemedText>
                    <StepperButton
                      label="Increase daily goal"
                      icon={<Plus size={15} color={theme.text} strokeWidth={2.5} />}
                      disabled={settings.dailyGoal >= 20}
                      onPress={() => persist({ dailyGoal: Math.min(20, settings.dailyGoal + 1) })}
                    />
                  </View>
                }
              />

              <SettingRow
                divider
                title="Upsolve reminder"
                subtitle="Nudge me when reviews are due"
                control={
                  <Switch
                    value={settings.remindUpsolve}
                    onValueChange={(value) => persist({ remindUpsolve: value })}
                    accessibilityLabel="Upsolve reminder"
                    trackColor={{
                      false: theme.backgroundSelected,
                      true: withAlpha(theme.accent, 0.6),
                    }}
                    thumbColor={settings.remindUpsolve ? theme.accent : theme.textMuted}
                  />
                }
              />
            </Card>

            {error ? (
              <ThemedText variant="small" themeColor="danger">
                {error}
              </ThemedText>
            ) : null}
          </>
        )}
      </View>

      {/* ── Sign out ──────────────────────────────────────────────────── */}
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

      {/* ── About ─────────────────────────────────────────────────────── */}
      <View style={styles.section}>
        <SectionHeader title="About" />
        <Card>
          <View style={styles.aboutRow}>
            <ThemedText variant="small" themeColor="textSecondary">
              CodeClimb
            </ThemedText>
            <ThemedText variant="smallBold">v{APP_VERSION}</ThemedText>
          </View>
        </Card>
        <ThemedText variant="small" themeColor="textMuted">
          Revisions and settings are stored on this device; your profile syncs to your account when
          online.
        </ThemedText>
      </View>
    </ScreenContainer>
  );
}

/** Label + description on the left, control flush right inside a `ListRow`. */
function SettingRow({
  title,
  subtitle,
  control,
  divider,
  stacked = false,
}: {
  title: string;
  subtitle: string;
  control: React.ReactNode;
  divider?: boolean;
  /** Renders the control on its own line beneath the label (wide controls). */
  stacked?: boolean;
}) {
  const text = (
    <View style={styles.settingText}>
      <ThemedText variant="heading">{title}</ThemedText>
      <ThemedText variant="small" themeColor="textSecondary">
        {subtitle}
      </ThemedText>
    </View>
  );

  if (stacked) {
    return (
      <ListRow
        divider={divider}
        title={
          <View style={styles.settingStack}>
            {text}
            {control}
          </View>
        }
      />
    );
  }

  return (
    <ListRow
      divider={divider}
      title={
        <View style={styles.settingRow}>
          {text}
          {control}
        </View>
      }
    />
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
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  identityText: {
    flex: 1,
    gap: 2,
    minWidth: 0,
  },
  statRow: {
    flexDirection: 'row',
    gap: Spacing.stack,
  },
  section: {
    gap: Spacing.stack,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  settingStack: {
    gap: Spacing.two,
    minWidth: 0,
  },
  settingText: {
    flex: 1,
    gap: 2,
    minWidth: 0,
  },
  segment: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    borderRadius: Radius.pill,
    padding: Spacing.half,
    gap: Spacing.half,
  },
  segmentItem: {
    paddingVertical: 6,
    paddingHorizontal: Spacing.two,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentSelected: {
    ...Shadow.soft,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  stepperButton: {
    width: 30,
    height: 30,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperValue: {
    minWidth: 26,
    textAlign: 'center',
  },
  aboutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  pressed: {
    opacity: 0.7,
  },
});
