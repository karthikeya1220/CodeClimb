import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';

import { FormField, PrimaryButton } from '@/components/form-fields';
import { ScreenContainer } from '@/components/screen-container';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { isSupabaseConfigured } from '@/lib/supabase';
import { validateEmail } from '@/lib/validation';
import { useAuthStore } from '@/store/auth';

export default function ResetPasswordScreen() {
  const resetPassword = useAuthStore((state) => state.resetPassword);
  const busy = useAuthStore((state) => state.busy);
  const storeError = useAuthStore((state) => state.error);
  const clearError = useAuthStore((state) => state.clearError);
  const theme = useTheme();

  const [email, setEmail] = useState('');
  const [touched, setTouched] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [sent, setSent] = useState(false);

  const configured = isSupabaseConfigured();
  const emailCheck = validateEmail(email);
  const emailError = (touched || submitted) && !emailCheck.ok ? emailCheck.error : null;

  const onSubmit = () => {
    setSubmitted(true);
    clearError();
    if (!emailCheck.ok) {
      return;
    }
    void resetPassword(emailCheck.value).then((ok) => {
      if (ok) {
        setSent(true);
      }
    });
  };

  if (!configured) {
    return (
      <ScreenContainer title="Reset password" subtitle="CodeClimb">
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

  if (sent) {
    return (
      <ScreenContainer title="Check your email" subtitle="Password reset">
        <View
          style={[
            styles.notice,
            { backgroundColor: theme.backgroundElement, borderColor: theme.border },
          ]}
        >
          <ThemedText variant="default">
            If an account exists for{' '}
            <ThemedText variant="smallBold" themeColor="accent">
              {email}
            </ThemedText>
            , we sent a link to reset the password.
          </ThemedText>
          <ThemedText variant="small" themeColor="textSecondary">
            Open the link on this device, then set a new password.
          </ThemedText>
        </View>
        <PrimaryButton label="Back to sign in" onPress={() => router.replace('/login')} />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer title="Reset password" subtitle="We'll email you a reset link">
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
          onBlur={() => setTouched(true)}
          error={emailError}
          keyboardType="email-address"
          textContentType="emailAddress"
          autoComplete="email"
          returnKeyType="go"
          onSubmitEditing={onSubmit}
          placeholder="you@example.com"
        />

        {storeError ? (
          <ThemedText variant="small" themeColor="danger" accessibilityRole="alert">
            {storeError}
          </ThemedText>
        ) : null}

        <PrimaryButton
          label="Send reset link"
          onPress={onSubmit}
          disabled={!emailCheck.ok}
          busy={busy}
        />
        <PrimaryButton label="Back to sign in" variant="ghost" onPress={() => router.back()} />
      </KeyboardAvoidingView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: Spacing.three,
  },
  notice: {
    gap: Spacing.two,
    padding: Spacing.three,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
