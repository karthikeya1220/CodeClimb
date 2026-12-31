import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';

import { FormField, PrimaryButton } from '@/components/form-fields';
import { ProgressBar } from '@/components/progress-bar';
import { ScreenContainer } from '@/components/screen-container';
import { Card } from '@/components/surface';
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

type Step = 'profile' | 'leetcode' | 'milestone';

const STEPS: readonly Step[] = ['profile', 'leetcode', 'milestone'];

const STEP_TITLES: Record<Step, { title: string; subtitle: string }> = {
  profile: { title: 'Your profile', subtitle: 'How you appear in CodeClimb' },
  leetcode: { title: 'Link LeetCode', subtitle: 'Optional — you can add or change this later' },
  milestone: { title: 'Set your goal', subtitle: 'A long-term target for your climb' },
};

export default function OnboardingScreen() {
  const db = useSQLiteContext();
  const user = useAuthStore((state) => state.user);
  const updateProfile = useDataStore((state) => state.updateProfile);
  const saveAccount = useDataStore((state) => state.saveAccount);
  const saveGoals = useDataStore((state) => state.saveGoals);
  const dataError = useDataStore((state) => state.error);

  const [step, setStep] = useState<Step>('profile');
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [displayName, setDisplayName] = useState('');
  const [dailyGoal, setDailyGoal] = useState(3);
  const [nameTouched, setNameTouched] = useState(false);

  const [username, setUsername] = useState('');
  const [usernameError, setUsernameError] = useState<string | null>(null);

  const [solvedTarget, setSolvedTarget] = useState(DEFAULT_MILESTONES[0].targetValue);

  const nameCheck = validateDisplayName(displayName);
  const nameError = nameTouched && !nameCheck.ok ? nameCheck.error : null;

  const goto = (next: Step) => {
    setSubmitError(null);
    setStep(next);
  };

  const submitStep = () => {
    if (step === 'profile') {
      setNameTouched(true);
      if (!nameCheck.ok) return;
      goto('leetcode');
      return;
    }
    if (step === 'leetcode') {
      const value = username.trim();
      if (value) {
        const check = validateUsername('leetcode', value);
        if (!check.ok) {
          setUsernameError(check.error);
          return;
        }
      }
      setUsernameError(null);
      goto('milestone');
      return;
    }
    void complete();
  };

  const complete = async () => {
    if (!user) return;
    const validName = validateDisplayName(displayName);
    if (!validName.ok) {
      setStep('profile');
      setNameTouched(true);
      return;
    }

    setBusy(true);
    setSubmitError(null);
    try {
      const trimmedUser = username.trim();
      if (trimmedUser) {
        await saveAccount(db, user.id, {
          platform: 'leetcode',
          username: trimmedUser,
        });
      }

      await saveGoals(db, user.id, [
        { platform: 'leetcode', goalType: 'solved_count', targetValue: solvedTarget },
      ]);

      await updateProfile(db, user.id, {
        displayName: validName.value,
        dailyGoal,
        onboardingCompleted: true,
      });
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
        <ThemedText variant="small" themeColor="textMuted">
          Step {stepIndex + 1} of {STEPS.length}
        </ThemedText>
      }
    >
      <ProgressBar value={stepIndex + 1} max={STEPS.length} height={2} />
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
            <Card style={styles.card}>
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
                  onPress={() => setDailyGoal((v) => Math.max(1, v - 1))}
                />
                <ThemedText variant="title" style={styles.stepperValue}>
                  {dailyGoal}
                </ThemedText>
                <StepButton
                  label="Increase daily target"
                  symbol="+"
                  disabled={dailyGoal >= 20}
                  onPress={() => setDailyGoal((v) => Math.min(20, v + 1))}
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
            </Card>
          </>
        ) : null}

        {step === 'leetcode' ? (
          <>
            <FormField
              label="LeetCode username"
              value={username}
              onChangeText={(value) => {
                setUsername(value);
                setUsernameError(null);
              }}
              error={usernameError}
              autoCapitalize="none"
              returnKeyType="done"
              placeholder="Optional — leave blank to skip"
            />
            <ThemedText variant="small" themeColor="textMuted">
              Usernames are stored as unverified links. CodeClimb never asks for your LeetCode
              password or session cookie.
            </ThemedText>
          </>
        ) : null}

        {step === 'milestone' ? (
          <Card style={styles.card}>
            <View style={styles.cardHeader}>
              <ThemedText variant="heading">LeetCode milestone</ThemedText>
              <ThemedText variant="small" themeColor="textSecondary">
                Total problems solved
              </ThemedText>
            </View>
            <View style={styles.stepper}>
              <StepButton
                label="Decrease milestone target"
                symbol="−"
                disabled={solvedTarget <= 50}
                onPress={() => setSolvedTarget((v) => Math.max(50, v - 50))}
              />
              <ThemedText variant="title" style={styles.stepperValue}>
                {solvedTarget}
              </ThemedText>
              <StepButton
                label="Increase milestone target"
                symbol="+"
                disabled={solvedTarget >= 5000}
                onPress={() => setSolvedTarget((v) => Math.min(5000, v + 50))}
              />
            </View>
            <ThemedText variant="small" themeColor="textMuted">
              Default target: 500 solved problems. You can change this anytime.
            </ThemedText>
          </Card>
        ) : null}

        {(submitError ?? dataError) ? (
          <ThemedText variant="small" themeColor="danger" accessibilityRole="alert">
            {submitError ?? dataError}
          </ThemedText>
        ) : null}

        <PrimaryButton
          label={step === 'milestone' ? 'Start climbing' : 'Continue'}
          onPress={submitStep}
          busy={busy}
        />
        {step === 'leetcode' ? (
          <PrimaryButton
            label="Skip for now"
            variant="ghost"
            onPress={() => goto('milestone')}
            disabled={busy}
          />
        ) : null}
        {step === 'milestone' ? (
          <PrimaryButton
            label="Back"
            variant="ghost"
            onPress={() => goto('leetcode')}
            disabled={busy}
          />
        ) : null}
      </KeyboardAvoidingView>
    </ScreenContainer>
  );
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
        pressed && { opacity: 0.72 },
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
    gap: Spacing.three,
  },
  cardHeader: {
    gap: 2,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.four,
  },
  stepButton: {
    width: 40,
    height: 40,
    borderRadius: Radius.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperValue: {
    minWidth: 72,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
});
