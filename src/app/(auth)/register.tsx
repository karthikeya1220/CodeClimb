import { Link, router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';

import { FormField, PrimaryButton } from '@/components/form-fields';
import { ScreenContainer } from '@/components/screen-container';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { isSupabaseConfigured } from '@/lib/supabase';
import {
  validateEmail,
  validatePassword,
  validatePasswordConfirmation,
  type ValidationResult,
} from '@/lib/validation';
import { useAuthStore } from '@/store/auth';

export default function RegisterScreen() {
  const signUp = useAuthStore((state) => state.signUp);
  const busy = useAuthStore((state) => state.busy);
  const storeError = useAuthStore((state) => state.error);
  const clearError = useAuthStore((state) => state.clearError);
  const theme = useTheme();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [touched, setTouched] = useState({ email: false, password: false, confirmation: false });
  const [submitted, setSubmitted] = useState(false);
  const [confirmationSent, setConfirmationSent] = useState(false);

  const configured = isSupabaseConfigured();

  const emailCheck = validateEmail(email);
  const passwordCheck = validatePassword(password);
  const confirmationCheck = validatePasswordConfirmation(password, confirmation);

  const show = (key: keyof typeof touched, check: ValidationResult) =>
    (touched[key] || submitted) && !check.ok ? check.error : null;

  const canSubmit = emailCheck.ok && passwordCheck.ok && confirmationCheck.ok;

  const onSubmit = () => {
    setSubmitted(true);
    clearError();
    if (!emailCheck.ok || !passwordCheck.ok || !confirmationCheck.ok) {
      return;
    }
    void signUp(emailCheck.value, passwordCheck.value)
      .then((result) => {
        if (result === 'needs_confirmation') {
          setConfirmationSent(true);
        }
        // 'signed_in' ⇒ the root auth gate redirects automatically.
      })
      .catch(() => {
        /* the failure is surfaced through the store's error state */
      });
  };

  if (!configured) {
    return (
      <ScreenContainer title="Create account" subtitle="CodeClimb">
        <View
          style={[
            styles.notice,
            { backgroundColor: theme.backgroundElement, borderColor: theme.border },
          ]}
        >
          <ThemedText variant="heading">Server not configured</ThemedText>
          <ThemedText variant="small" themeColor="textSecondary">
            Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY in your .env file (see
            .env.example), then restart the dev server.
          </ThemedText>
        </View>
        <PrimaryButton label="Back" variant="ghost" onPress={() => router.back()} />
      </ScreenContainer>
    );
  }

  if (confirmationSent) {
    return (
      <ScreenContainer title="Check your email" subtitle="One more step">
        <View
          style={[
            styles.notice,
            { backgroundColor: theme.backgroundElement, borderColor: theme.border },
          ]}
        >
          <ThemedText variant="default">
            We sent a confirmation link to{' '}
            <ThemedText variant="smallBold" themeColor="accent">
              {email}
            </ThemedText>
            .
          </ThemedText>
          <ThemedText variant="small" themeColor="textSecondary">
            Confirm your address, then sign in. You can close this screen.
          </ThemedText>
        </View>
        <PrimaryButton label="Go to sign in" onPress={() => router.replace('/login')} />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer title="Create account" subtitle="Start your climb in minutes">
      <KeyboardAvoidingView
        style={styles.form}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <FormField
          label="Email"
          value={email}
          onChangeText={(value) => {
            setEmail(value);
            clearError();
          }}
          onBlur={() => setTouched((state) => ({ ...state, email: true }))}
          error={show('email', emailCheck)}
          keyboardType="email-address"
          textContentType="emailAddress"
          autoComplete="email"
          returnKeyType="next"
          placeholder="you@example.com"
        />
        <FormField
          label="Password"
          value={password}
          onChangeText={(value) => {
            setPassword(value);
            clearError();
          }}
          onBlur={() => setTouched((state) => ({ ...state, password: true }))}
          error={show('password', passwordCheck)}
          hint="At least 8 characters"
          secureTextEntry
          textContentType="newPassword"
          autoComplete="new-password"
          returnKeyType="next"
          placeholder="Create a password"
        />
        <FormField
          label="Confirm password"
          value={confirmation}
          onChangeText={(value) => {
            setConfirmation(value);
            clearError();
          }}
          onBlur={() => setTouched((state) => ({ ...state, confirmation: true }))}
          error={show('confirmation', confirmationCheck)}
          secureTextEntry
          textContentType="newPassword"
          autoComplete="new-password"
          returnKeyType="go"
          onSubmitEditing={onSubmit}
          placeholder="Repeat the password"
        />

        {storeError ? (
          <ThemedText variant="small" themeColor="danger" accessibilityRole="alert">
            {storeError}
          </ThemedText>
        ) : null}

        <PrimaryButton
          label="Create account"
          onPress={onSubmit}
          disabled={!canSubmit}
          busy={busy}
        />

        <View style={styles.links}>
          <ThemedText variant="small" themeColor="textSecondary">
            Already have an account?
          </ThemedText>
          <Link href="/login" asChild>
            <ThemedText variant="smallBold" themeColor="accent" accessibilityRole="link">
              Sign in
            </ThemedText>
          </Link>
        </View>
      </KeyboardAvoidingView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: Spacing.three,
  },
  links: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingTop: Spacing.two,
  },
  notice: {
    gap: Spacing.two,
    padding: Spacing.three,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
