import { router } from 'expo-router';
import { Eye, EyeOff } from 'lucide-react-native';
import { useEffect, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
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
  type TextInputProps,
} from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';

import { PressableScale } from './pressable-scale';

import { Fonts } from '@/constants/theme';

const WAVE_HEIGHT = 84;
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
 * High-contrast split auth shell:
 * - Pure white top header aligned to the same `maxWidth: 400` column as the
 *   form so wide screens never fling the logo/action apart.
 * - Organic SVG wave transitioning seamlessly into deep obsidian (`#070707`).
 * - Single UI-thread form settle animation respecting Reduced Motion.
 */
export function AuthShell({ title, topAction, children }: AuthShellProps) {
  const insets = useSafeAreaInsets();
  const formY = useSharedValue(12);
  const formOpacity = useSharedValue(0);
  const waveShift = useSharedValue(0);

  useEffect(() => {
    formOpacity.set(
      withTiming(1, { duration: 220, easing: EASE_OUT, reduceMotion: ReduceMotion.System }),
    );
    formY.set(
      withTiming(0, { duration: 260, easing: EASE_OUT, reduceMotion: ReduceMotion.System }),
    );
    // Subtle ambient horizontal wave drift respecting Reduced Motion.
    waveShift.set(
      withRepeat(
        withSequence(
          withTiming(-10, {
            duration: 5200,
            easing: Easing.inOut(Easing.sin),
            reduceMotion: ReduceMotion.System,
          }),
          withTiming(10, {
            duration: 5200,
            easing: Easing.inOut(Easing.sin),
            reduceMotion: ReduceMotion.System,
          }),
        ),
        -1,
        true,
      ),
    );
  }, [formOpacity, formY, waveShift]);

  const formAnimatedStyle = useAnimatedStyle(() => ({
    opacity: formOpacity.get(),
    transform: [{ translateY: formY.get() }],
  }));

  const waveAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: waveShift.get() }, { scaleX: 1.08 }],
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
          {/* White top header locked to the same editorial column as the form */}
          <View style={[styles.topBand, { paddingTop: Math.max(insets.top, 20) + 12 }]}>
            <View style={styles.topInner}>
              <View style={styles.topNav}>
                <BrandMark />
                {topAction ? (
                  <Pressable
                    onPress={() => router.push(topAction.href)}
                    accessibilityRole="link"
                    accessibilityLabel={topAction.label}
                    style={({ pressed }) => [styles.topAction, pressed && styles.pressed]}
                  >
                    <View style={styles.topActionInner}>
                      <View style={styles.topIconBox}>{topAction.icon}</View>
                      <Text style={styles.topActionLabel}>{topAction.label}</Text>
                    </View>
                  </Pressable>
                ) : (
                  <View style={styles.topActionPlaceholder} />
                )}
              </View>

              <Text style={styles.title} accessibilityRole="header">
                {title}
              </Text>
            </View>
          </View>

          {/* Organic curved transition wave with subtle ambient micro-parallax */}
          <View style={styles.waveWrap} pointerEvents="none">
            <Animated.View style={[styles.waveInner, waveAnimatedStyle]}>
              <Svg
                width="100%"
                height={WAVE_HEIGHT}
                viewBox="0 0 390 84"
                preserveAspectRatio="none"
              >
                <Path
                  d="M0,0 L390,0 L390,4 C362,24 330,42 290,44 C250,46 226,78 184,78 C136,78 114,44 70,42 C40,40 18,30 0,20 Z"
                  fill="#FFFFFF"
                />
              </Svg>
            </Animated.View>
          </View>

          {/* Deep obsidian lower form area */}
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
    <Svg
      width={28}
      height={28}
      viewBox="0 0 28 28"
      accessibilityRole="image"
      accessibilityLabel="CodeClimb"
    >
      <Path
        d="M9.5 3.5 C12.5 5.2, 15.5 5.2, 18.5 3.5 C21.8 1.6, 26.4 6.2, 24.5 9.5 C22.8 12.5, 22.8 15.5, 24.5 18.5 C26.4 21.8, 21.8 26.4, 18.5 24.5 C15.5 22.8, 12.5 22.8, 9.5 24.5 C6.2 26.4, 1.6 21.8, 3.5 18.5 C5.2 15.5, 5.2 12.5, 3.5 9.5 C1.6 6.2, 6.2 1.6, 9.5 3.5 Z"
        fill="#0D0D0F"
      />
      <Path d="M14 9.5 L18.5 14 L14 18.5 L9.5 14 Z" fill="#FFFFFF" />
    </Svg>
  );
}

export type DarkPillInputHandle = ComponentRef<typeof TextInput>;

type DarkPillFieldProps = TextInputProps & {
  label: string;
  error?: string | null;
  hint?: string;
  inputRef?: Ref<DarkPillInputHandle>;
};

/**
 * Accessible dark pill input:
 * - Visible >=3:1 boundary border in resting, focus, and error states.
 * - Centered text with balanced 44x44 password toggle touch target.
 * - Clear live-region error announcement (`accessibilityRole="alert"`).
 */
export function DarkPillField({
  label,
  error,
  hint,
  inputRef,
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
          ref={inputRef}
          accessibilityLabel={label}
          autoCapitalize="none"
          autoCorrect={false}
          placeholderTextColor="#8B8B94"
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
            accessibilityRole="button"
            accessibilityLabel={revealed ? 'Hide password' : 'Show password'}
            style={({ pressed }) => [styles.eyeBtn, pressed && styles.pressed]}
          >
            {revealed ? (
              <EyeOff size={18} color="#B4B4BC" strokeWidth={1.75} />
            ) : (
              <Eye size={18} color="#B4B4BC" strokeWidth={1.75} />
            )}
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text style={styles.fieldError} accessibilityRole="alert" accessibilityLiveRegion="polite">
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
 * Full-width obsidian pill button with a crisp frame-0 spectrum border ring.
 * Uses pure nested Views + a tiny corner-safe linear gradient background (no
 * `onLayout` flicker or unrendered frame-0 border!).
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

  return (
    <PressableScale
      onPress={onPress}
      disabled={inactive}
      pressedScale={0.97}
      containerStyle={styles.gradBtnOuter}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: inactive, busy }}
      style={[styles.gradBtnShell, inactive && styles.gradBtnDisabled]}
    >
      {/* Spectrum gradient ring behind the inner obsidian pill */}
      <Svg
        style={StyleSheet.absoluteFill}
        width="100%"
        height="100%"
        viewBox="0 0 100 10"
        preserveAspectRatio="none"
        pointerEvents="none"
      >
        <Defs>
          <LinearGradient id="ccAuthRing" x1="0%" y1="0%" x2="100%" y2="0%">
            <Stop offset="0%" stopColor="#9B5CFF" />
            <Stop offset="50%" stopColor="#E85D9A" />
            <Stop offset="100%" stopColor="#FF9F43" />
          </LinearGradient>
        </Defs>
        <Path d="M0,0 L100,0 L100,10 L0,10 Z" fill="url(#ccAuthRing)" />
      </Svg>

      {/* Inner obsidian pill inset by 1.5px -> razor-sharp uniform border at every width */}
      <View style={[styles.gradBtnInner, icon ? styles.gradBtnWithIcon : null]}>
        {busy ? (
          <ActivityIndicator size="small" color="#F5F5F7" />
        ) : icon ? (
          <View style={styles.btnIconBox}>{icon}</View>
        ) : null}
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
    paddingBottom: 14,
    alignItems: 'center',
  },
  topInner: {
    width: '100%',
    maxWidth: 400,
    gap: 28,
  },
  topNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
  },
  topAction: {
    minHeight: 44,
    justifyContent: 'center',
    paddingLeft: 8,
    paddingRight: 2,
  },
  topActionInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  topIconBox: {
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topActionPlaceholder: {
    width: 44,
    height: 44,
  },
  topActionLabel: {
    fontFamily: Fonts.medium,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '500',
    color: '#111110',
    letterSpacing: -0.2,
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  title: {
    fontFamily: Fonts.semiBold,
    fontSize: 32,
    lineHeight: 38,
    fontWeight: '600',
    color: '#0D0D0F',
    letterSpacing: -0.9,
    textAlign: 'center',
  },
  waveWrap: {
    backgroundColor: '#070707',
    marginTop: -1,
    height: WAVE_HEIGHT,
    width: '100%',
    overflow: 'hidden',
  },
  waveInner: {
    width: '100%',
    height: WAVE_HEIGHT,
  },
  formArea: {
    flex: 1,
    backgroundColor: '#070707',
    paddingHorizontal: 24,
    paddingTop: 22,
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
    fontFamily: Fonts.medium,
    fontSize: 13.5,
    fontWeight: '500',
    color: '#B2B2BA',
    textAlign: 'center',
    letterSpacing: 0.1,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#19191C',
    borderRadius: 999,
    height: 52,
    paddingHorizontal: 6,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  input: {
    flex: 1,
    height: '100%',
    fontFamily: Fonts.regular,
    fontSize: 15,
    color: '#F5F5F7',
    textAlign: 'center',
    paddingHorizontal: 14,
  },
  inputFocused: {
    borderColor: 'rgba(255, 255, 255, 0.52)',
    backgroundColor: '#212126',
  },
  inputError: {
    borderColor: '#E57A6D',
  },
  eyeSpacer: {
    width: 44,
  },
  eyeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fieldError: {
    fontFamily: Fonts.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: '#F08A7D',
    textAlign: 'center',
  },
  fieldHint: {
    fontFamily: Fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: '#9A9AA2',
    textAlign: 'center',
  },
  gradBtnOuter: {
    width: '100%',
    marginTop: 10,
  },
  gradBtnShell: {
    width: '100%',
    height: 54,
    borderRadius: 999,
    padding: 1.5,
    overflow: 'hidden',
    backgroundColor: '#9B5CFF',
  },
  gradBtnDisabled: {
    opacity: 0.55,
  },
  gradBtnInner: {
    flex: 1,
    borderRadius: 999,
    backgroundColor: '#0B0B0D',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 22,
  },
  gradBtnWithIcon: {
    paddingLeft: 20,
    paddingRight: 22,
  },
  btnIconBox: {
    width: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gradBtnLabel: {
    fontFamily: Fonts.medium,
    fontSize: 15.5,
    lineHeight: 20,
    fontWeight: '500',
    color: '#F5F5F7',
    letterSpacing: -0.15,
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  pressed: {
    opacity: 0.65,
  },
});
