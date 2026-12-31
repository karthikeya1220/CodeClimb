import { Link } from 'expo-router';
import { Eye, EyeOff } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type LayoutChangeEvent,
  type TextInputProps,
} from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { PressableScale } from './pressable-scale';

import { Fonts } from '@/constants/theme';

const WAVE_HEIGHT = 96;
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

type AuthShellProps = {
  title: string;
  topAction?: {
    label: string;
    href: '/login' | '/register' | '/reset-password';
    icon: ReactNode;
  };
  children: ReactNode;
};

/**
 * High-contrast sculpted auth layout:
 * Pure white asymmetric wave header transitioning into a deep obsidian (#070707)
 * lower canvas, paired with a single UI-thread form settle animation.
 */
export function AuthShell({ title, topAction, children }: AuthShellProps) {
  const insets = useSafeAreaInsets();
  const formY = useSharedValue(14);
  const formOpacity = useSharedValue(0);

  useEffect(() => {
    formOpacity.set(
      withTiming(1, { duration: 240, easing: EASE_OUT, reduceMotion: ReduceMotion.System }),
    );
    formY.set(
      withTiming(0, { duration: 280, easing: EASE_OUT, reduceMotion: ReduceMotion.System }),
    );
  }, [formOpacity, formY]);

  const formAnimatedStyle = useAnimatedStyle(() => ({
    opacity: formOpacity.get(),
    transform: [{ translateY: formY.get() }],
  }));

  return (
    <View style={styles.root}>
      <KeyboardAvoidingView
        style={styles.flex1}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.flex1}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          bounces={false}
        >
          {/* White sculptural header */}
          <View style={[styles.topBand, { paddingTop: Math.max(insets.top, 20) + 14 }]}>
            <View style={styles.topNav}>
              <BrandMark />
              {topAction ? (
                <Link href={topAction.href} asChild>
                  <Pressable
                    accessibilityRole="link"
                    accessibilityLabel={topAction.label}
                    hitSlop={8}
                    style={({ pressed }) => [styles.topAction, pressed && styles.pressed]}
                  >
                    {topAction.icon}
                    <Text style={styles.topActionLabel}>{topAction.label}</Text>
                  </Pressable>
                </Link>
              ) : (
                <View />
              )}
            </View>

            <Text style={styles.title}>{title}</Text>
          </View>

          {/* Asymmetric organic wave (dips center-left, sweeps high on right) */}
          <View style={styles.waveWrap} pointerEvents="none">
            <Svg width="100%" height={WAVE_HEIGHT} viewBox="0 0 390 96" preserveAspectRatio="none">
              <Path
                d="M0,0 L390,0 L390,4 C364,28 332,48 292,50 C252,52 228,88 182,88 C132,88 112,50 68,48 C38,46 16,34 0,24 Z"
                fill="#FFFFFF"
              />
            </Svg>
          </View>

          {/* Deep obsidian lower form canvas */}
          <View style={[styles.formArea, { paddingBottom: Math.max(insets.bottom, 24) + 28 }]}>
            <Animated.View style={[styles.formInner, formAnimatedStyle]}>{children}</Animated.View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

/** Minimal geometric 4-node CodeClimb mark in pure ink. */
function BrandMark() {
  return (
    <Svg width={28} height={28} viewBox="0 0 28 28" accessibilityLabel="CodeClimb">
      <Path
        d="M9.5 3.5 C12.5 5.2, 15.5 5.2, 18.5 3.5 C21.8 1.6, 26.4 6.2, 24.5 9.5 C22.8 12.5, 22.8 15.5, 24.5 18.5 C26.4 21.8, 21.8 26.4, 18.5 24.5 C15.5 22.8, 12.5 22.8, 9.5 24.5 C6.2 26.4, 1.6 21.8, 3.5 18.5 C5.2 15.5, 5.2 12.5, 3.5 9.5 C1.6 6.2, 6.2 1.6, 9.5 3.5 Z"
        fill="#0D0D0F"
      />
      <Path d="M14 9.5 L18.5 14 L14 18.5 L9.5 14 Z" fill="#FFFFFF" />
    </Svg>
  );
}

type DarkPillFieldProps = TextInputProps & {
  label: string;
  error?: string | null;
  hint?: string;
};

/**
 * Tactile sculpted dark pill input with balanced centered text, subtle top
 * inset sheen, and built-in password visibility toggle when `secureTextEntry`.
 */
export function DarkPillField({
  label,
  error,
  hint,
  secureTextEntry,
  onFocus,
  onBlur,
  ...rest
}: DarkPillFieldProps) {
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const isPassword = Boolean(secureTextEntry);

  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View
        style={[styles.inputWrap, focused && styles.inputFocused, error ? styles.inputError : null]}
      >
        {isPassword ? <View style={styles.eyeSpacer} /> : null}
        <TextInput
          accessibilityLabel={label}
          autoCapitalize="none"
          placeholderTextColor="#7A7A82"
          secureTextEntry={isPassword && !revealed}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          {...rest}
          style={styles.input}
        />
        {isPassword ? (
          <Pressable
            onPress={() => setRevealed((prev) => !prev)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={revealed ? 'Hide password' : 'Show password'}
            style={({ pressed }) => [styles.eyeBtn, pressed && styles.pressed]}
          >
            {revealed ? (
              <EyeOff size={17} color="#9A9AA2" strokeWidth={1.75} />
            ) : (
              <Eye size={17} color="#9A9AA2" strokeWidth={1.75} />
            )}
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text style={styles.fieldError} accessibilityRole="alert">
          {error}
        </Text>
      ) : hint ? (
        <Text style={styles.fieldHint}>{hint}</Text>
      ) : null}
    </View>
  );
}

type GradientPillButtonProps = {
  label: string;
  icon?: ReactNode;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  accessibilityLabel?: string;
};

/**
 * Signature obsidian pill button with a **measured**, unstretched multi-stop
 * spectrum border (`#9B5CFF → #E85D9A → #FF9F43`) and UI-thread press scale.
 */
export function GradientPillButton({
  label,
  icon,
  onPress,
  disabled = false,
  busy = false,
  accessibilityLabel,
}: GradientPillButtonProps) {
  const inactive = disabled || busy;
  const [size, setSize] = useState({ width: 0, height: 52 });

  const handleLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width !== size.width || height !== size.height) {
      setSize({ width, height });
    }
  };

  const rx = Math.max(0, (size.height - 1.5) / 2);

  return (
    <PressableScale
      onPress={onPress}
      disabled={inactive}
      pressedScale={0.97}
      onLayout={handleLayout}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: inactive, busy }}
      style={[styles.gradBtnWrap, inactive && styles.gradBtnDisabled]}
    >
      {size.width > 0 ? (
        <Svg
          style={StyleSheet.absoluteFill}
          width={size.width}
          height={size.height}
          pointerEvents="none"
        >
          <Defs>
            <LinearGradient id="codeclimbAuthBorder" x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor="#9B5CFF" />
              <Stop offset="50%" stopColor="#E85D9A" />
              <Stop offset="100%" stopColor="#FF9F43" />
            </LinearGradient>
          </Defs>
          <Rect
            x={0.75}
            y={0.75}
            width={size.width - 1.5}
            height={size.height - 1.5}
            rx={rx}
            ry={rx}
            fill="#0B0B0D"
            stroke="url(#codeclimbAuthBorder)"
            strokeWidth={1.5}
          />
        </Svg>
      ) : null}
      <View style={styles.gradBtnInner}>
        {busy ? <ActivityIndicator size="small" color="#F5F5F7" /> : icon}
        <Text style={styles.gradBtnLabel}>{label}</Text>
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#070707',
  },
  flex1: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    backgroundColor: '#070707',
  },
  topBand: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 24,
    paddingBottom: 16,
    gap: 36,
  },
  topNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  topActionLabel: {
    fontFamily: Fonts.medium,
    fontSize: 14.5,
    fontWeight: '500',
    color: '#111110',
    letterSpacing: -0.2,
  },
  title: {
    fontFamily: Fonts.semiBold,
    fontSize: 34,
    lineHeight: 40,
    fontWeight: '600',
    color: '#0D0D0F',
    letterSpacing: -1.0,
    textAlign: 'center',
  },
  waveWrap: {
    backgroundColor: '#070707',
    marginTop: -1,
    height: WAVE_HEIGHT,
  },
  formArea: {
    flex: 1,
    backgroundColor: '#070707',
    paddingHorizontal: 24,
    paddingTop: 24,
    alignItems: 'center',
  },
  formInner: {
    width: '100%',
    maxWidth: 400,
    gap: 18,
  },
  field: {
    gap: 8,
  },
  fieldLabel: {
    fontFamily: Fonts.regular,
    fontSize: 13.5,
    color: '#9A9AA2',
    textAlign: 'center',
    letterSpacing: 0.1,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E1E21',
    borderRadius: 999,
    height: 52,
    paddingHorizontal: 18,
    borderWidth: 1,
    borderColor: 'transparent',
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
  },
  input: {
    flex: 1,
    height: '100%',
    fontFamily: Fonts.regular,
    fontSize: 15,
    color: '#F5F5F7',
    textAlign: 'center',
    paddingHorizontal: 4,
  },
  inputFocused: {
    borderColor: 'rgba(255, 255, 255, 0.24)',
    backgroundColor: '#242428',
  },
  inputError: {
    borderColor: '#E06C5F',
  },
  eyeSpacer: {
    width: 30,
  },
  eyeBtn: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fieldError: {
    fontFamily: Fonts.regular,
    fontSize: 12.5,
    color: '#E57A6D',
    textAlign: 'center',
  },
  fieldHint: {
    fontFamily: Fonts.regular,
    fontSize: 12,
    color: '#8E8E95',
    textAlign: 'center',
  },
  gradBtnWrap: {
    height: 52,
    borderRadius: 999,
    overflow: 'hidden',
    marginTop: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  gradBtnDisabled: {
    opacity: 0.45,
  },
  gradBtnInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
  },
  gradBtnLabel: {
    fontFamily: Fonts.medium,
    fontSize: 15.5,
    fontWeight: '500',
    color: '#F5F5F7',
    letterSpacing: -0.15,
  },
  pressed: {
    opacity: 0.65,
  },
});
