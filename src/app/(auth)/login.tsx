import { Link, router } from 'expo-router';
import { TriangleAlert } from 'lucide-react-native';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';

import { FormField, PrimaryButton } from '@/components/form-fields';
import { ScreenContainer } from '@/components/screen-container';
import { Notice } from '@/components/states';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { isSupabaseConfigured } from '@/lib/supabase';
import { validateEmail, validatePassword } from '@/lib/validation';
import { useAuthStore } from '@/store/auth';

export default function LoginScreen() {
  const signIn = useAuthStore((state) => state.signIn);
  const busy = useAuthStore((state) => state.busy);
  const storeError = useAuthStore((state) => state.error);
  const clearError = useAuthStore((state) => state.clearError);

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
      <ScreenContainer eyebrow="CodeClimb" title="Sign in" subtitle="Sign in to keep climbing">
        <Notice tone="warning" icon={TriangleAlert}>
          <ThemedText variant="heading">Server not configured</ThemedText>
          <ThemedText variant="small" themeColor="textSecondary">
            Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY in your .env file (see
            .env.example), then restart the dev server.
          </ThemedText>
        </Notice>
        <PrimaryButton label="Back" variant="ghost" onPress={() => router.back()} />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer eyebrow="CodeClimb" title="Welcome back" subtitle="Sign in to keep climbing">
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
          action={
            <Link href="/reset-password" asChild>
              <ThemedText
                variant="smallBold"
                themeColor="accent"
                accessibilityRole="link"
                accessibilityLabel="Forgot password"
              >
                Forgot password?
              </ThemedText>
            </Link>
          }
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
          <ThemedText variant="small" themeColor="textSecondary">
            No account yet?
          </ThemedText>
          <Link href="/register" asChild>
            <ThemedText
              variant="smallBold"
              themeColor="accent"
              accessibilityRole="link"
              accessibilityLabel="Create an account"
            >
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
});
