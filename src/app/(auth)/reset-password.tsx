import { Link, router } from 'expo-router';
import { LogIn, Mail, TriangleAlert } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AuthShell, DarkPillField, GradientPillButton } from '@/components/auth-shell';
import { Fonts } from '@/constants/theme';
import { isSupabaseConfigured } from '@/lib/supabase';
import { validateEmail } from '@/lib/validation';
import { useAuthStore } from '@/store/auth';

export default function ResetPasswordScreen() {
  const resetPassword = useAuthStore((state) => state.resetPassword);
  const busy = useAuthStore((state) => state.busy);
  const storeError = useAuthStore((state) => state.error);
  const clearError = useAuthStore((state) => state.clearError);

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
      <AuthShell title="Reset">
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

  if (sent) {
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
            If an account exists for {email}, we sent a link to reset your password.
          </Text>
        </View>
        <GradientPillButton
          label="Back to Sign In"
          icon={<LogIn size={17} color="#F5F5F7" strokeWidth={1.75} />}
          onPress={() => router.replace('/login')}
        />
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Reset"
      topAction={{
        label: 'Sign In',
        href: '/login',
        icon: <LogIn size={18} color="#111110" strokeWidth={1.6} />,
      }}
    >
      <Text style={styles.subtitle}>Enter your account email and we will send a reset link.</Text>

      <DarkPillField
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
        <Text style={styles.storeError} accessibilityRole="alert">
          {storeError}
        </Text>
      ) : null}

      <GradientPillButton
        label="Send Reset Link"
        icon={<Mail size={17} color="#F5F5F7" strokeWidth={1.75} />}
        onPress={onSubmit}
        disabled={!emailCheck.ok}
        busy={busy}
      />

      <View style={styles.footer}>
        <Link href="/login" asChild>
          <Pressable accessibilityRole="link" accessibilityLabel="Back to sign in">
            <Text style={styles.mutedLink}>Back to Sign In</Text>
          </Pressable>
        </Link>
      </View>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  subtitle: {
    fontFamily: Fonts.regular,
    fontSize: 13.5,
    lineHeight: 19,
    color: '#8E8E95',
    textAlign: 'center',
    paddingBottom: 6,
  },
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
    paddingTop: 18,
  },
  mutedLink: {
    fontFamily: Fonts.regular,
    fontSize: 13.5,
    color: '#8E8E95',
  },
});
