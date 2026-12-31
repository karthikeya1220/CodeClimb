import { router } from 'expo-router';
import { ArrowRight, LogIn } from 'lucide-react-native';
import { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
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
import Svg, { Circle, Path } from 'react-native-svg';

import { GradientPillButton } from '@/components/auth-shell';
import { Fonts } from '@/constants/theme';
import { hapticImpact, hapticTick } from '@/utils/haptics';

const WAVE_HEIGHT = 76;
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

const PREVIEW_HEAT = [
  '#1E2220',
  '#1E4C32',
  '#257647',
  '#36B064',
  '#1E4C32',
  '#68DF94',
  '#36B064',
  '#257647',
  '#1E2220',
  '#36B064',
  '#68DF94',
  '#257647',
  '#36B064',
  '#68DF94',
] as const;

const PILLARS = [
  {
    title: 'Focus without noise',
    detail: 'Guided 25, 45, or 90-minute sessions with phase cues and attempt laps.',
  },
  {
    title: 'Remember every pattern',
    detail: 'SM-2 spaced repetition queue and an offline curated roadmap.',
  },
  {
    title: 'Private & offline-first',
    detail: 'Stored locally on your device. Never asks for your LeetCode password.',
  },
] as const;

/**
 * Thoughtful pre-login Welcome screen matching CodeClimb's signature split
 * visual world (crisp white editorial header → organic wave → obsidian canvas).
 */
export default function WelcomeScreen() {
  const insets = useSafeAreaInsets();
  const bodyOpacity = useSharedValue(0);
  const bodyY = useSharedValue(16);
  const waveShift = useSharedValue(0);

  useEffect(() => {
    bodyOpacity.set(
      withTiming(1, { duration: 280, easing: EASE_OUT, reduceMotion: ReduceMotion.System }),
    );
    bodyY.set(
      withTiming(0, { duration: 320, easing: EASE_OUT, reduceMotion: ReduceMotion.System }),
    );
    waveShift.set(
      withRepeat(
        withSequence(
          withTiming(-9, {
            duration: 5400,
            easing: Easing.inOut(Easing.sin),
            reduceMotion: ReduceMotion.System,
          }),
          withTiming(9, {
            duration: 5400,
            easing: Easing.inOut(Easing.sin),
            reduceMotion: ReduceMotion.System,
          }),
        ),
        -1,
        true,
      ),
    );
  }, [bodyOpacity, bodyY, waveShift]);

  const bodyAnimStyle = useAnimatedStyle(() => ({
    opacity: bodyOpacity.get(),
    transform: [{ translateY: bodyY.get() }],
  }));

  const waveAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: waveShift.get() }, { scaleX: 1.08 }],
  }));

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.flex1}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        {/* Crisp white editorial top band */}
        <View style={[styles.topBand, { paddingTop: Math.max(insets.top, 20) + 12 }]}>
          <View style={styles.column}>
            <View style={styles.topNav}>
              <View style={styles.brandRow}>
                <BrandMark />
                <Text style={styles.brandName}>CodeClimb</Text>
              </View>
              <Pressable
                onPress={() => {
                  hapticTick();
                  router.push('/login');
                }}
                accessibilityRole="link"
                accessibilityLabel="Sign In"
                style={({ pressed }) => [styles.signInTop, pressed && styles.pressed]}
              >
                <LogIn size={16} color="#111110" strokeWidth={1.75} />
                <Text style={styles.signInTopLabel}>Sign In</Text>
              </Pressable>
            </View>

            <View style={styles.heroCopy}>
              <Text style={styles.heroTitle} accessibilityRole="header">
                Climb LeetCode,{'\n'}calmly.
              </Text>
              <Text style={styles.heroSubtitle}>
                A quiet, offline-first companion for daily practice, spaced repetition, and contest
                readiness.
              </Text>
            </View>
          </View>
        </View>

        {/* Breathing organic wave transition (white → obsidian) */}
        <View style={styles.waveWrap} pointerEvents="none">
          <Animated.View style={[styles.waveInner, waveAnimStyle]}>
            <Svg width="100%" height={WAVE_HEIGHT} viewBox="0 0 390 76" preserveAspectRatio="none">
              <Path
                d="M0,0 L390,0 L390,6 C356,28 320,44 278,46 C238,48 214,72 174,72 C128,72 106,42 64,40 C36,38 16,28 0,18 Z"
                fill="#FFFFFF"
              />
            </Svg>
          </Animated.View>
        </View>

        {/* Obsidian lower showcase + CTAs */}
        <View style={[styles.lowerBand, { paddingBottom: Math.max(insets.bottom, 24) + 20 }]}>
          <Animated.View style={[styles.lowerInner, bodyAnimStyle]}>
            {/* Sculpted product preview artifact */}
            <View
              style={styles.previewCard}
              accessible={false}
              importantForAccessibility="no-hide-descendants"
            >
              <View style={styles.previewTop}>
                <View style={styles.previewDonutWrap}>
                  <Svg width={46} height={46}>
                    <Circle
                      cx={23}
                      cy={23}
                      r={18}
                      stroke="rgba(255,255,255,0.10)"
                      strokeWidth={4.5}
                      fill="none"
                    />
                    <Circle
                      cx={23}
                      cy={23}
                      r={18}
                      stroke="#55C17B"
                      strokeWidth={4.5}
                      strokeLinecap="round"
                      strokeDasharray={`${2 * Math.PI * 18} ${2 * Math.PI * 18}`}
                      strokeDashoffset={2 * Math.PI * 18 * 0.33}
                      fill="none"
                      transform="rotate(-90 23 23)"
                    />
                  </Svg>
                  <Text style={styles.donutText}>2/3</Text>
                </View>

                <View style={styles.previewStats}>
                  <Text style={styles.previewTitle}>Daily rhythm</Text>
                  <Text style={styles.previewSub}>14-day streak · 1 freeze credit</Text>
                </View>

                <View style={styles.liveChip}>
                  <View style={styles.liveDot} />
                  <Text style={styles.liveLabel}>SM-2</Text>
                </View>
              </View>

              <View style={styles.heatStrip}>
                {PREVIEW_HEAT.map((color, idx) => (
                  <View key={idx} style={[styles.heatCell, { backgroundColor: color }]} />
                ))}
              </View>

              <View style={styles.previewMetaRow}>
                <Text style={styles.metaText}>Easy 48%</Text>
                <Text style={styles.metaDot}>·</Text>
                <Text style={styles.metaText}>Med 39%</Text>
                <Text style={styles.metaDot}>·</Text>
                <Text style={styles.metaText}>Hard 13%</Text>
              </View>
            </View>

            {/* Restrained 3-point product promise */}
            <View style={styles.pillars}>
              {PILLARS.map((item, idx) => (
                <View key={item.title} style={[styles.pillarRow, idx > 0 && styles.pillarDivider]}>
                  <View style={styles.pillarDot} />
                  <View style={styles.pillarText}>
                    <Text style={styles.pillarTitle}>{item.title}</Text>
                    <Text style={styles.pillarDetail}>{item.detail}</Text>
                  </View>
                </View>
              ))}
            </View>

            {/* Primary & secondary auth actions */}
            <View style={styles.ctaBlock}>
              <GradientPillButton
                label="Get started"
                icon={<ArrowRight size={17} color="#F5F5F7" strokeWidth={1.9} />}
                onPress={() => {
                  hapticImpact();
                  router.push('/register');
                }}
              />

              <View style={styles.switchRow}>
                <Text style={styles.switchHint}>Already climbing?</Text>
                <Pressable
                  onPress={() => {
                    hapticTick();
                    router.push('/login');
                  }}
                  accessibilityRole="link"
                  accessibilityLabel="Sign in to existing account"
                  style={({ pressed }) => pressed && styles.pressed}
                >
                  <Text style={styles.switchLink}>Sign in</Text>
                </Pressable>
              </View>

              <Text style={styles.trustNote}>Free forever · No LeetCode password required</Text>
            </View>
          </Animated.View>
        </View>
      </ScrollView>
    </View>
  );
}

function BrandMark() {
  return (
    <Svg
      width={26}
      height={26}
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
    alignItems: 'center',
  },
  column: {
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
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  brandName: {
    fontFamily: Fonts.semiBold,
    fontSize: 16,
    fontWeight: '600',
    color: '#0D0D0F',
    letterSpacing: -0.35,
    includeFontPadding: false,
  },
  signInTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingLeft: 10,
    paddingRight: 2,
  },
  signInTopLabel: {
    fontFamily: Fonts.medium,
    fontSize: 15,
    fontWeight: '500',
    color: '#111110',
    letterSpacing: -0.2,
    includeFontPadding: false,
  },
  heroCopy: {
    gap: 10,
  },
  heroTitle: {
    fontFamily: Fonts.semiBold,
    fontSize: 36,
    lineHeight: 40,
    fontWeight: '600',
    color: '#0D0D0F',
    letterSpacing: -1.1,
  },
  heroSubtitle: {
    fontFamily: Fonts.regular,
    fontSize: 15,
    lineHeight: 22,
    color: '#575652',
    maxWidth: 340,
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
  lowerBand: {
    flex: 1,
    backgroundColor: '#070707',
    paddingHorizontal: 24,
    paddingTop: 18,
    alignItems: 'center',
  },
  lowerInner: {
    width: '100%',
    maxWidth: 400,
    gap: 24,
  },
  previewCard: {
    backgroundColor: '#141416',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)',
    padding: 16,
    gap: 14,
  },
  previewTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  previewDonutWrap: {
    width: 46,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  donutText: {
    position: 'absolute',
    fontFamily: Fonts.semiBold,
    fontSize: 11,
    color: '#F5F5F7',
    fontVariant: ['tabular-nums'],
  },
  previewStats: {
    flex: 1,
    gap: 2,
  },
  previewTitle: {
    fontFamily: Fonts.semiBold,
    fontSize: 15,
    color: '#F5F5F7',
    letterSpacing: -0.2,
  },
  previewSub: {
    fontFamily: Fonts.regular,
    fontSize: 12.5,
    color: '#9A9A9F',
  },
  liveChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(85,193,123,0.14)',
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#55C17B',
  },
  liveLabel: {
    fontFamily: Fonts.medium,
    fontSize: 10.5,
    color: '#8BE2A8',
    letterSpacing: 0.3,
  },
  heatStrip: {
    flexDirection: 'row',
    gap: 4,
  },
  heatCell: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: 4,
  },
  previewMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaText: {
    fontFamily: Fonts.regular,
    fontSize: 11.5,
    color: '#8C8C93',
    fontVariant: ['tabular-nums'],
  },
  metaDot: {
    color: '#525257',
    fontSize: 11.5,
  },
  pillars: {
    gap: 0,
  },
  pillarRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 12,
  },
  pillarDivider: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
  },
  pillarDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#8E8E95',
    marginTop: 7,
  },
  pillarText: {
    flex: 1,
    gap: 2,
  },
  pillarTitle: {
    fontFamily: Fonts.medium,
    fontSize: 14.5,
    color: '#F4F3EF',
    letterSpacing: -0.15,
  },
  pillarDetail: {
    fontFamily: Fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: '#8E8E95',
  },
  ctaBlock: {
    alignItems: 'center',
    gap: 14,
    paddingTop: 2,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  switchHint: {
    fontFamily: Fonts.regular,
    fontSize: 13.5,
    color: '#8E8E95',
  },
  switchLink: {
    fontFamily: Fonts.medium,
    fontSize: 13.5,
    fontWeight: '500',
    color: '#F5F5F7',
  },
  trustNote: {
    fontFamily: Fonts.regular,
    fontSize: 11.5,
    color: '#6E6E75',
    textAlign: 'center',
    letterSpacing: 0.1,
  },
  pressed: {
    opacity: 0.65,
  },
});
