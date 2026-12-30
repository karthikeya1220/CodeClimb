import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';

import { FormField, PrimaryButton } from '@/components/form-fields';
import { ScreenContainer } from '@/components/screen-container';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  DEFAULT_MILESTONES,
  validateDailyGoal,
  validateDisplayName,
  validateUsername,
} from '@/lib/validation';
import { useAuthStore } from '@/store/auth';
import { useDataStore } from '@/store/data';
import type { PlatformId } from '@/types';

type Step = 'profile' | 'platforms' | 'milestones';

const STEPS: readonly Step[] = ['profile', 'platforms', 'milestones'];

const STEP_TITLES: Record<Step, { title: string; subtitle: string }> = {
  profile: { title: 'Your profile', subtitle: 'How you will appear in CodeClimb' },
  platforms: { title: 'Link platforms', subtitle: 'Optional — you can add these any time' },
  milestones: { title: 'Set milestones', subtitle: 'Targets for your climb (editable later)' },
};

/**
 * Three-step onboarding: profile → optional platform usernames → milestones.
 *
 * Completion is atomic: profile, accounts and goals are saved together via the
 * data store (local-first, so it also works offline), then
 * `onboarding_completed` flips and the root gate routes into the tabs.
 */
export default function OnboardingScreen() {
  const db = useSQLiteContext();
  const theme = useTheme();
  const user = useAuthStore((state) => state.user);
  const updateProfile = useDataStore((state) => state.updateProfile);
  const saveAccount = useDataStore((state) => state.saveAccount);
  const saveGoals = useDataStore((state) => state.saveGoals);
  const dataError = useDataStore((state) => state.error);

  const [step, setStep] = useState<Step>('profile');
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Step 1: profile
  const [displayName, setDisplayName] = useState('');
  const [dailyGoal, setDailyGoal] = useState(3);
  const [nameTouched, setNameTouched] = useState(false);

  // Step 2: optional platform usernames (empty = not linked)
  const [usernames, setUsernames] = useState<Record<PlatformId, string>>({
    leetcode: '',
    codeforces: '',
    codechef: '',
  });
  const [usernameErrors, setUsernameErrors] = useState<Partial<Record<PlatformId, string>>>({});

  // Step 3: milestones (task defaults)
  const [milestones, setMilestones] = useState(() =>
    DEFAULT_MILESTONES.map((entry) => ({ ...entry })),
  );

  const nameCheck = validateDisplayName(displayName);
  const nameError = nameTouched && !nameCheck.ok ? nameCheck.error : null;

  const goto = (next: Step) => {
    setSubmitError(null);
    setStep(next);
  };

  const submitStep = () => {
    if (step === 'profile') {
      setNameTouched(true);
      if (!nameCheck.ok) {
        return;
      }
      goto('platforms');
      return;
    }
    if (step === 'platforms') {
      // Validate only the fields the user actually filled in (linking is
      // optional — blank fields are simply skipped).
      const errors: Partial<Record<PlatformId, string>> = {};
      (Object.keys(usernames) as PlatformId[]).forEach((platform) => {
        const value = usernames[platform].trim();
        if (value) {
          const check = validateUsername(platform, value);
          if (!check.ok) {
            errors[platform] = check.error;
          }
        }
      });
      setUsernameErrors(errors);
      if (Object.keys(errors).length > 0) {
        return;
      }
      goto('milestones');
      return;
    }
    void complete();
  };

  const complete = async () => {
    if (!user) {
      return;
    }
    // Re-validate at submit time (the check from render may be stale).
    const nameCheck = validateDisplayName(displayName);
    if (!nameCheck.ok) {
      setStep('profile');
      setNameTouched(true);
      return;
    }
    setBusy(true);
    setSubmitError(null);
    try {
      // 1. Any platform usernames the user entered (always 'unverified' —
      //    entering a username is not verification).
      const linked = (Object.keys(usernames) as PlatformId[]).filter((platform) =>
        usernames[platform].trim(),
      );
      for (const platform of linked) {
        await saveAccount(db, user.id, {
          platform,
          username: usernames[platform].trim(),
        });
      }

      // 2. Milestones.
      await saveGoals(
        db,
        user.id,
        milestones.map((entry) => ({
          platform: entry.platform,
          goalType: entry.goalType,
          targetValue: entry.targetValue,
        })),
      );

      // 3. Profile LAST: flipping onboarding_completed changes the root guard,
      //    which routes into the tabs — by then everything else is saved (or
      //    queued offline).
      await updateProfile(db, user.id, {
        displayName: nameCheck.value,
        dailyGoal,
        onboardingCompleted: true,
      });
      // Success: the root gate sees onboardingCompleted and routes to tabs.
    } catch (cause) {
      setSubmitError(
        cause instanceof Error ? cause.message : 'Could not finish setup. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  const stepIndex = STEPS.indexOf(step);

  return (
    <ScreenContainer
      title={STEP_TITLES[step].title}
      subtitle={STEP_TITLES[step].subtitle}
      trailing={
        <ThemedText variant="label" themeColor="textMuted">
          {stepIndex + 1}/{STEPS.length}
        </ThemedText>
      }
    >
      <KeyboardAvoidingView
        style={styles.form}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {step === 'profile' ? (
          <>
            <FormField
              label="Display name"
              value={displayName}
              onChangeText={(value) => {
                setDisplayName(value);
                setNameTouched(true);
              }}
              onBlur={() => setNameTouched(true)}
              error={nameError}
              textContentType="name"
              autoComplete="name"
              returnKeyType="next"
              placeholder="Alex Climber"
              hint="2–50 characters"
            />
            <View
              style={[
                styles.card,
                { backgroundColor: theme.backgroundElement, borderColor: theme.border },
              ]}
            >
              <View style={styles.cardHeader}>
                <ThemedText variant="heading">Daily target</ThemedText>
                <ThemedText variant="small" themeColor="textSecondary">
                  Problems per day
                </ThemedText>
              </View>
              <View style={styles.stepper}>
                <StepButton
                  label="Decrease daily target"
                  symbol="−"
                  disabled={dailyGoal <= 1}
                  onPress={() => setDailyGoal((value) => Math.max(1, value - 1))}
                />
                <ThemedText variant="title" style={styles.stepperValue}>
                  {dailyGoal}
                </ThemedText>
                <StepButton
                  label="Increase daily target"
                  symbol="+"
                  disabled={dailyGoal >= 20}
                  onPress={() => setDailyGoal((value) => Math.min(20, value + 1))}
                />
              </View>
              {(() => {
                const check = validateDailyGoal(dailyGoal);
                return check.ok ? null : (
                  <ThemedText variant="small" themeColor="danger">
                    {check.error}
                  </ThemedText>
                );
              })()}
            </View>
          </>
        ) : null}

        {step === 'platforms' ? (
          <>
            {(Object.keys(usernames) as PlatformId[]).map((platform) => (
              <FormField
                key={platform}
                label={
                  platform === 'leetcode'
                    ? 'LeetCode username'
                    : platform === 'codeforces'
                      ? 'Codeforces handle'
                      : 'CodeChef username'
                }
                value={usernames[platform]}
                onChangeText={(value) => {
                  setUsernames((state) => ({ ...state, [platform]: value }));
                  setUsernameErrors((state) => ({ ...state, [platform]: undefined }));
                }}
                error={usernameErrors[platform]}
                autoCapitalize="none"
                returnKeyType="next"
                placeholder={`Optional — leave blank to skip`}
                accessibilityHint={`Skippable ${platform} username`}
              />
            ))}
            <ThemedText variant="small" themeColor="textMuted">
              Usernames are saved as unverified links. CodeClimb does not check them yet.
            </ThemedText>
          </>
        ) : null}

        {step === 'milestones' ? (
          <View style={styles.milestones}>
            {milestones.map((entry, index) => (
              <View
                key={entry.platform}
                style={[
                  styles.card,
                  { backgroundColor: theme.backgroundElement, borderColor: theme.border },
                ]}
              >
                <View style={styles.cardHeader}>
                  <ThemedText variant="heading">{milestoneTitle(entry.platform)}</ThemedText>
                  <ThemedText variant="small" themeColor="textSecondary">
                    {milestoneGoalLabel(entry.goalType)} · target {entry.targetValue}
                  </ThemedText>
                </View>
                <View style={styles.stepper}>
                  <StepButton
                    label={`Decrease ${entry.platform} target`}
                    symbol="−"
                    disabled={entry.targetValue <= goalStep(entry.goalType).min}
                    onPress={() =>
                      setMilestones((state) =>
                        state.map((item, i) =>
                          i === index
                            ? {
                                ...item,
                                targetValue: Math.max(
                                  goalStep(item.goalType).min,
                                  item.targetValue - goalStep(item.goalType).delta,
                                ),
                              }
                            : item,
                        ),
                      )
                    }
                  />
                  <ThemedText variant="subtitle" style={styles.stepperValue}>
                    {entry.targetValue}
                  </ThemedText>
                  <StepButton
                    label={`Increase ${entry.platform} target`}
                    symbol="+"
                    disabled={entry.targetValue >= goalStep(entry.goalType).max}
                    onPress={() =>
                      setMilestones((state) =>
                        state.map((item, i) =>
                          i === index
                            ? {
                                ...item,
                                targetValue: Math.min(
                                  goalStep(item.goalType).max,
                                  item.targetValue + goalStep(item.goalType).delta,
                                ),
                              }
                            : item,
                        ),
                      )
                    }
                  />
                </View>
              </View>
            ))}
            <ThemedText variant="small" themeColor="textMuted">
              Defaults: 500 solved, Specialist (1400), 4-star. Adjust to taste.
            </ThemedText>
          </View>
        ) : null}

        {(submitError ?? dataError) ? (
          <ThemedText variant="small" themeColor="danger" accessibilityRole="alert">
            {submitError ?? dataError}
          </ThemedText>
        ) : null}

        <PrimaryButton
          label={step === 'milestones' ? 'Start climbing' : 'Continue'}
          onPress={submitStep}
          busy={busy}
        />
        {step === 'platforms' ? (
          <PrimaryButton
            label="Skip for now"
            variant="ghost"
            onPress={() => goto('milestones')}
            disabled={busy}
          />
        ) : null}
        {step === 'milestones' ? (
          <PrimaryButton
            label="Back"
            variant="ghost"
            onPress={() => goto('platforms')}
            disabled={busy}
          />
        ) : null}
      </KeyboardAvoidingView>
    </ScreenContainer>
  );
}

/** Step sizes per goal type (rating moves in 100s, stars in 1s, solved in 50s). */
function goalStep(goalType: 'solved_count' | 'rating' | 'stars'): {
  min: number;
  max: number;
  delta: number;
} {
  switch (goalType) {
    case 'rating':
      return { min: 800, max: 4000, delta: 100 };
    case 'stars':
      return { min: 1, max: 7, delta: 1 };
    default:
      return { min: 50, max: 10000, delta: 50 };
  }
}

function milestoneTitle(platform: PlatformId): string {
  switch (platform) {
    case 'leetcode':
      return 'LeetCode';
    case 'codeforces':
      return 'Codeforces';
    default:
      return 'CodeChef';
  }
}

function milestoneGoalLabel(goalType: 'solved_count' | 'rating' | 'stars'): string {
  switch (goalType) {
    case 'solved_count':
      return 'Problems solved';
    case 'rating':
      return 'Rating';
    default:
      return 'Star rating';
  }
}

function StepButton({
  label,
  symbol,
  disabled,
  onPress,
}: {
  label: string;
  symbol: string;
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
        styles.stepButton,
        { backgroundColor: theme.backgroundSelected, opacity: disabled ? 0.4 : 1 },
        pressed && { opacity: 0.7 },
      ]}
    >
      <ThemedText variant="heading">{symbol}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: Spacing.three,
  },
  card: {
    gap: Spacing.two,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.md,
    padding: Spacing.three,
  },
  cardHeader: {
    gap: 2,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
  },
  stepButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperValue: {
    minWidth: 64,
    textAlign: 'center',
  },
  milestones: {
    gap: Spacing.two,
  },
});
