import { Link, router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';

import { FormField, PrimaryButton } from '@/components/form-fields';
import { ScreenContainer } from '@/components/screen-container';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { isSupabaseConfigured } from '@/lib/supabase';
import { validateEmail, validatePassword } from '@/lib/validation';
import { useAuthStore } from '@/store/auth';

export default function LoginScreen() {
  const signIn = useAuthStore((state) => state.signIn);
  const busy = useAuthStore((state) => state.busy);
  const storeError = useAuthStore((state) => state.error);
  const clearError = useAuthStore((state) => state.clearError);
  const theme = useTheme();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [touched, setTouched] = useState({ email: false, password: false });
  const [submitted, setSubmitted] = useState(false);

  const configured = isSupabaseConfigured();

  const emailCheck = validateEmail(email);
  const passwordCheck = validatePassword(password);
  const emailError = (touched.email || submitted) && !emailCheck.ok ? emailCheck.error : null;
  const passwordError =
    (touched.password || submitted) && !passwordCheck.ok ? passwordCheck.error : null;

  const canSubmit = emailCheck.ok && passwordCheck.ok;

  const onSubmit = () => {
    setSubmitted(true);
    clearError();
    if (!emailCheck.ok || !passwordCheck.ok) {
      return;
    }
    // On success the root auth gate sees `authenticated` and redirects.
    void signIn(emailCheck.value, passwordCheck.value);
  };

  if (!configured) {
    return (
      <ScreenContainer title="Sign in" subtitle="CodeClimb">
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

  return (
    <ScreenContainer title="Welcome back" subtitle="Sign in to keep climbing">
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
          error={emailError}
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
          error={passwordError}
          secureTextEntry
          textContentType="password"
          autoComplete="password"
          returnKeyType="go"
          onSubmitEditing={onSubmit}
          placeholder="Your password"
        />

        {storeError ? (
          <ThemedText variant="small" themeColor="danger" accessibilityRole="alert">
            {storeError}
          </ThemedText>
        ) : null}

        <PrimaryButton label="Sign in" onPress={onSubmit} disabled={!canSubmit} busy={busy} />

        <View style={styles.links}>
          <Link href="/reset-password" asChild>
            <ThemedText variant="smallBold" themeColor="accent" accessibilityRole="link">
              Forgot password?
            </ThemedText>
          </Link>
          <ThemedText variant="small" themeColor="textSecondary">
            No account yet?
          </ThemedText>
          <Link href="/register" asChild>
            <ThemedText variant="smallBold" themeColor="accent" accessibilityRole="link">
              Create one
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
