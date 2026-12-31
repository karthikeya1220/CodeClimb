import { Link, router } from 'expo-router';
import { LogIn, Mail, TriangleAlert, UserPlus } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AuthShell, DarkPillField, GradientPillButton } from '@/components/auth-shell';
import { Fonts } from '@/constants/theme';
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
      })
      .catch(() => {
        /* surfaced through store error state */
      });
  };

  if (!configured) {
    return (
      <AuthShell title="Sign Up">
        <View style={styles.notice}>
          <TriangleAlert size={18} color="#E0A85B" strokeWidth={1.75} />
          <Text style={styles.noticeText}>
            Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY in .env, then restart.
          </Text>
        </View>
        <GradientPillButton label="Back" onPress={() => router.back()} />
      </AuthShell>
    );
  }

  if (confirmationSent) {
    return (
      <AuthShell
        title="Check Email"
        topAction={{
          label: 'Sign In',
          href: '/login',
          icon: <LogIn size={18} color="#111110" strokeWidth={1.6} />,
        }}
      >
        <View style={styles.notice}>
          <Mail size={18} color="#F5F5F7" strokeWidth={1.75} />
          <Text style={styles.noticeText}>
            We sent a confirmation link to {email}. Confirm your address, then sign in.
          </Text>
        </View>
        <GradientPillButton
          label="Go to Sign In"
          icon={<LogIn size={17} color="#F5F5F7" strokeWidth={1.75} />}
          onPress={() => router.replace('/login')}
        />
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Sign Up"
      topAction={{
        label: 'Sign In',
        href: '/login',
        icon: <LogIn size={18} color="#111110" strokeWidth={1.6} />,
      }}
    >
      <DarkPillField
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

      <DarkPillField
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

      <DarkPillField
        label="Confirm Password"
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
        placeholder="Repeat password"
      />

      {storeError ? (
        <Text style={styles.storeError} accessibilityRole="alert">
          {storeError}
        </Text>
      ) : null}

      <GradientPillButton
        label="Create Account"
        icon={<UserPlus size={17} color="#F5F5F7" strokeWidth={1.75} />}
        onPress={onSubmit}
        disabled={!canSubmit}
        busy={busy}
      />

      <View style={styles.footer}>
        <View style={styles.switchRow}>
          <Text style={styles.switchHint}>Already have an account?</Text>
          <Link href="/login" asChild>
            <Pressable accessibilityRole="link" accessibilityLabel="Sign in">
              <Text style={styles.switchLink}>Sign In</Text>
            </Pressable>
          </Link>
        </View>
      </View>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#1E1E21',
    borderRadius: 16,
    padding: 16,
  },
  noticeText: {
    flex: 1,
    fontFamily: Fonts.regular,
    fontSize: 13.5,
    lineHeight: 19,
    color: '#D5D5DA',
  },
  storeError: {
    fontFamily: Fonts.regular,
    fontSize: 13,
    color: '#E57A6D',
    textAlign: 'center',
  },
  footer: {
    alignItems: 'center',
    paddingTop: 16,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  switchHint: {
    fontFamily: Fonts.regular,
    fontSize: 13.5,
    color: '#6E6E74',
  },
  switchLink: {
    fontFamily: Fonts.medium,
    fontSize: 13.5,
    fontWeight: '500',
    color: '#F5F5F7',
  },
});
