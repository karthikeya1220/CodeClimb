import { useSQLiteContext } from 'expo-sqlite';
import { Minus, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';

import { CircleButton } from '@/components/circle-button';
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
import { useSettingsStore } from '@/store/settings';

type Step = 'profile' | 'leetcode' | 'milestone';

const STEPS: readonly Step[] = ['profile', 'leetcode', 'milestone'];
const DAILY_PRESETS = [1, 2, 3, 5];
const MILESTONE_PRESETS = [100, 250, 500, 1000];

const STEP_TITLES: Record<Step, { title: string; subtitle: string }> = {
  profile: { title: 'Your profile', subtitle: 'How you appear in CodeClimb' },
  leetcode: { title: 'Link LeetCode', subtitle: 'Optional — add or change this anytime' },
  milestone: { title: 'Set your goal', subtitle: 'A long-term target for your climb' },
};

export default function OnboardingScreen() {
  const db = useSQLiteContext();
  const theme = useTheme();
  const user = useAuthStore((state) => state.user);
  const updateProfile = useDataStore((state) => state.updateProfile);
  const saveAccount = useDataStore((state) => state.saveAccount);
  const saveGoals = useDataStore((state) => state.saveGoals);
  const saveSettings = useSettingsStore((state) => state.save);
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

      // Home/Practice read the daily goal from settings, not the profile —
      // persist it there too so the onboarding choice actually takes effect.
      await saveSettings(db, { dailyGoal });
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
        <ThemedText variant="small" themeColor="muted">
          Step {stepIndex + 1} of {STEPS.length}
        </ThemedText>
      }
    >
      <ProgressBar value={stepIndex + 1} max={STEPS.length} height={3} />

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
                <ThemedText variant="small" themeColor="muted">
                  Problems per day
                </ThemedText>
              </View>
              <View style={styles.stepper}>
                <CircleButton
                  size={40}
                  disabled={dailyGoal <= 1}
                  onPress={() => setDailyGoal((v) => Math.max(1, v - 1))}
                  accessibilityLabel="Decrease daily target"
                >
                  <Minus size={16} color={theme.strong} strokeWidth={2} />
                </CircleButton>
                <ThemedText variant="display" style={styles.stepperValue}>
                  {dailyGoal}
                </ThemedText>
                <CircleButton
                  size={40}
                  disabled={dailyGoal >= 20}
                  onPress={() => setDailyGoal((v) => Math.min(20, v + 1))}
                  accessibilityLabel="Increase daily target"
                >
                  <Plus size={16} color={theme.strong} strokeWidth={2} />
                </CircleButton>
              </View>
              <View style={styles.presetRow}>
                {DAILY_PRESETS.map((preset) => {
                  const selected = dailyGoal === preset;
                  return (
                    <Pressable
                      key={preset}
                      onPress={() => setDailyGoal(preset)}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      style={({ pressed }) => [
                        styles.presetChip,
                        {
                          backgroundColor: selected ? theme.primaryBg : theme.track,
                        },
                        pressed && { opacity: 0.7 },
                      ]}
                    >
                      <ThemedText
                        variant="smallBold"
                        style={{ color: selected ? theme.primaryText : theme.muted }}
                      >
                        {preset}/day
                      </ThemedText>
                    </Pressable>
                  );
                })}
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
            <ThemedText variant="small" themeColor="muted">
              Usernames are stored as unverified links. CodeClimb never asks for your LeetCode
              password or session cookie.
            </ThemedText>
          </>
        ) : null}

        {step === 'milestone' ? (
          <Card style={styles.card}>
            <View style={styles.cardHeader}>
              <ThemedText variant="heading">LeetCode milestone</ThemedText>
              <ThemedText variant="small" themeColor="muted">
                Total problems solved
              </ThemedText>
            </View>
            <View style={styles.stepper}>
              <CircleButton
                size={40}
                disabled={solvedTarget <= 50}
                onPress={() => setSolvedTarget((v) => Math.max(50, v - 50))}
                accessibilityLabel="Decrease milestone target"
              >
                <Minus size={16} color={theme.strong} strokeWidth={2} />
              </CircleButton>
              <ThemedText variant="display" style={styles.stepperValue}>
                {solvedTarget}
              </ThemedText>
              <CircleButton
                size={40}
                disabled={solvedTarget >= 5000}
                onPress={() => setSolvedTarget((v) => Math.min(5000, v + 50))}
                accessibilityLabel="Increase milestone target"
              >
                <Plus size={16} color={theme.strong} strokeWidth={2} />
              </CircleButton>
            </View>
            <View style={styles.presetRow}>
              {MILESTONE_PRESETS.map((preset) => {
                const selected = solvedTarget === preset;
                return (
                  <Pressable
                    key={preset}
                    onPress={() => setSolvedTarget(preset)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    style={({ pressed }) => [
                      styles.presetChip,
                      {
                        backgroundColor: selected ? theme.primaryBg : theme.track,
                      },
                      pressed && { opacity: 0.7 },
                    ]}
                  >
                    <ThemedText
                      variant="smallBold"
                      style={{ color: selected ? theme.primaryText : theme.muted }}
                    >
                      {preset}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>
            <ThemedText variant="small" themeColor="muted">
              You can update this target anytime from Profile or Progress.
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
          <>
            <PrimaryButton
              label="Skip for now"
              variant="ghost"
              onPress={() => goto('milestone')}
              disabled={busy}
            />
            <PrimaryButton
              label="Back"
              variant="ghost"
              onPress={() => goto('profile')}
              disabled={busy}
            />
          </>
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
  stepperValue: {
    minWidth: 78,
    textAlign: 'center',
  },
  presetRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
  },
  presetChip: {
    borderRadius: Radius.pill,
    paddingVertical: 7,
    paddingHorizontal: 13,
  },
});
