import { Link, router } from 'expo-router';
import { LogIn, Mail, TriangleAlert, UserPlus } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  AuthShell,
  DarkPillField,
  GradientPillButton,
  type DarkPillInputHandle,
} from '@/components/auth-shell';
import { Fonts } from '@/constants/theme';
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase';
import {
  validateEmail,
  validatePassword,
  validatePasswordConfirmation,
  type ValidationResult,
} from '@/lib/validation';
import { useAuthStore } from '@/store/auth';

function passwordStrength(pw: string): { score: number; label: string; color: string } {
  if (!pw) return { score: 0, label: '', color: '#3A3A40' };
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (/\d/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw) || (/[A-Z]/.test(pw) && /[a-z]/.test(pw))) score += 1;
  if (score <= 1) return { score: 1, label: 'Weak · add length or a number', color: '#E57A6D' };
  if (score === 2) return { score: 2, label: 'Fair · add a symbol for strength', color: '#D9A05B' };
  return { score: 3, label: 'Strong password', color: '#55C17B' };
}

export default function RegisterScreen() {
  const signUp = useAuthStore((state) => state.signUp);
  const busy = useAuthStore((state) => state.busy);
  const storeError = useAuthStore((state) => state.error);
  const clearError = useAuthStore((state) => state.clearError);

  const passwordRef = useRef<DarkPillInputHandle>(null);
  const confirmRef = useRef<DarkPillInputHandle>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [touched, setTouched] = useState({ email: false, password: false, confirmation: false });
  const [submitted, setSubmitted] = useState(false);
  const [confirmationSent, setConfirmationSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [resendNotice, setResendNotice] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => setCooldown((s) => Math.max(0, s - 1)), 1_000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const configured = isSupabaseConfigured();

  const emailCheck = validateEmail(email);
  const passwordCheck = validatePassword(password);
  const confirmationCheck = validatePasswordConfirmation(password, confirmation);
  const strength = useMemo(() => passwordStrength(password), [password]);

  const show = (key: keyof typeof touched, check: ValidationResult) =>
    (touched[key] || submitted) && !check.ok ? check.error : null;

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
          setCooldown(60);
        }
      })
      .catch(() => {
        /* surfaced through store error state */
      });
  };

  const handleResend = async () => {
    if (cooldown > 0 || !emailCheck.ok) return;
    setResendNotice(null);
    try {
      const { error } = await getSupabase().auth.resend({
        type: 'signup',
        email: emailCheck.value,
      });
      if (error) {
        setResendNotice(error.message);
      } else {
        setResendNotice('Confirmation email resent.');
        setCooldown(60);
      }
    } catch {
      setResendNotice('Could not resend right now. Try again shortly.');
    }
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
        <Pressable
          onPress={() => void handleResend()}
          disabled={cooldown > 0}
          accessibilityRole="button"
          style={({ pressed }) => [styles.resendBtn, pressed && { opacity: 0.65 }]}
        >
          <Text style={styles.resendText}>
            {cooldown > 0 ? `Resend email in ${cooldown}s` : 'Resend confirmation email'}
          </Text>
        </Pressable>
        {resendNotice ? <Text style={styles.resendNotice}>{resendNotice}</Text> : null}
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
        submitBehavior="submit"
        onSubmitEditing={() => passwordRef.current?.focus()}
        placeholder="you@example.com"
      />

      <DarkPillField
        inputRef={passwordRef}
        label="Password"
        value={password}
        onChangeText={(value) => {
          setPassword(value);
          clearError();
        }}
        onBlur={() => setTouched((state) => ({ ...state, password: true }))}
        error={show('password', passwordCheck)}
        secureTextEntry
        textContentType="newPassword"
        autoComplete="new-password"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => confirmRef.current?.focus()}
        placeholder="Create a password"
      />

      {/* Live 3-segment password strength indicator */}
      {password.length > 0 ? (
        <View style={styles.strengthWrap} accessibilityLiveRegion="polite">
          <View style={styles.strengthTrack}>
            {[1, 2, 3].map((step) => (
              <View
                key={step}
                style={[
                  styles.strengthSeg,
                  {
                    backgroundColor: strength.score >= step ? strength.color : '#2A2A2F',
                  },
                ]}
              />
            ))}
          </View>
          <Text style={[styles.strengthLabel, { color: strength.color }]}>{strength.label}</Text>
        </View>
      ) : null}

      <DarkPillField
        inputRef={confirmRef}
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
  strengthWrap: {
    gap: 6,
    marginTop: -6,
    paddingHorizontal: 14,
  },
  strengthTrack: {
    flexDirection: 'row',
    gap: 6,
  },
  strengthSeg: {
    flex: 1,
    height: 3,
    borderRadius: 99,
  },
  strengthLabel: {
    fontFamily: Fonts.regular,
    fontSize: 11.5,
    textAlign: 'center',
  },
  resendBtn: {
    alignItems: 'center',
    paddingVertical: 10,
  },
  resendText: {
    fontFamily: Fonts.medium,
    fontSize: 13.5,
    color: '#B2B2BA',
  },
  resendNotice: {
    fontFamily: Fonts.regular,
    fontSize: 12.5,
    color: '#8E8E95',
    textAlign: 'center',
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
