import { Link, router } from 'expo-router';
import { LogIn, TriangleAlert, UserCircle } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  AuthShell,
  DarkPillField,
  GradientPillButton,
  type DarkPillInputHandle,
} from '@/components/auth-shell';
import { Fonts } from '@/constants/theme';
import { isSupabaseConfigured } from '@/lib/supabase';
import { validateEmail, validatePassword } from '@/lib/validation';
import { useAuthStore } from '@/store/auth';

export default function LoginScreen() {
  const signIn = useAuthStore((state) => state.signIn);
  const busy = useAuthStore((state) => state.busy);
  const storeError = useAuthStore((state) => state.error);
  const clearError = useAuthStore((state) => state.clearError);

  const passwordRef = useRef<DarkPillInputHandle>(null);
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

  const onSubmit = () => {
    setSubmitted(true);
    clearError();
    if (!emailCheck.ok || !passwordCheck.ok) {
      return;
    }
    void signIn(emailCheck.value, passwordCheck.value);
  };

  if (!configured) {
    return (
      <AuthShell title="Sign In">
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

  return (
    <AuthShell
      title="Sign In"
      topAction={{
        label: 'Sign Up',
        href: '/register',
        icon: <UserCircle size={20} color="#111110" strokeWidth={1.5} />,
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
        error={emailError}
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
        error={passwordError}
        secureTextEntry
        textContentType="password"
        autoComplete="password"
        returnKeyType="go"
        onSubmitEditing={onSubmit}
        placeholder="••••••••••••"
      />

      {storeError ? (
        <Text style={styles.storeError} accessibilityRole="alert">
          {storeError}
        </Text>
      ) : null}

      <GradientPillButton
        label="Sign In"
        icon={<LogIn size={17} color="#F5F5F7" strokeWidth={1.75} />}
        onPress={onSubmit}
        busy={busy}
      />

      <View style={styles.footer}>
        <Link href="/reset-password" asChild>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel="Forgot password"
            style={({ pressed }) => pressed && styles.pressed}
          >
            <Text style={styles.mutedLink}>Forgot password?</Text>
          </Pressable>
        </Link>

        <View style={styles.switchRow}>
          <Text style={styles.switchHint}>No account yet?</Text>
          <Link href="/register" asChild>
            <Pressable accessibilityRole="link" accessibilityLabel="Create an account">
              <Text style={styles.switchLink}>Create one</Text>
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
    gap: 16,
    paddingTop: 20,
  },
  mutedLink: {
    fontFamily: Fonts.regular,
    fontSize: 13.5,
    color: '#8E8E95',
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
  pressed: {
    opacity: 0.65,
  },
});
