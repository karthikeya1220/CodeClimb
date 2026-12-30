import { Platform, StyleSheet, Text, type TextProps } from 'react-native';

import { Fonts, ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type ThemedTextVariant =
  | 'hero'
  | 'display'
  | 'title'
  | 'subtitle'
  | 'heading'
  | 'default'
  | 'small'
  | 'smallBold'
  | 'label'
  | 'eyebrow'
  | 'metric'
  | 'metricLarge'
  | 'code';

export type ThemedTextProps = TextProps & {
  variant?: ThemedTextVariant;
  themeColor?: ThemeColor;
};

export function ThemedText({ style, variant = 'default', themeColor, ...rest }: ThemedTextProps) {
  const theme = useTheme();

  return (
    <Text style={[{ color: theme[themeColor ?? 'text'] }, styles[variant], style]} {...rest} />
  );
}

/**
 * Editorial type scale. Hierarchy is carried by size and weight only —
 * the family stays the native system font so the app feels platform-native.
 * Numerals use tabular figures wherever values line up in columns.
 */
const styles = StyleSheet.create({
  /* Large editorial page heading / greeting */
  hero: {
    fontSize: 32,
    lineHeight: 37,
    fontWeight: '700',
    letterSpacing: -0.9,
  },
  /* Big standalone numbers */
  display: {
    fontSize: 30,
    lineHeight: 34,
    fontWeight: '600',
    letterSpacing: -0.7,
    fontVariant: ['tabular-nums'],
  },
  /* Modal / secondary page title */
  title: {
    fontSize: 22,
    lineHeight: 27,
    fontWeight: '700',
    letterSpacing: -0.45,
  },
  subtitle: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.25,
    fontVariant: ['tabular-nums'],
  },
  /* Row and card titles */
  heading: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    letterSpacing: -0.15,
  },
  default: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '400',
    letterSpacing: -0.1,
  },
  small: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
    letterSpacing: -0.05,
  },
  smallBold: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    letterSpacing: -0.05,
    fontVariant: ['tabular-nums'],
  },
  /* Section eyebrow / field label */
  label: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    letterSpacing: -0.05,
  },
  /* Wide-tracked micro label (dates, section kickers) */
  eyebrow: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600',
    letterSpacing: 0.8,
  },
  /* Primary metric value */
  metric: {
    fontSize: 21,
    lineHeight: 25,
    fontWeight: '600',
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
  },
  /* Hero metric inside the flagship progress module */
  metricLarge: {
    fontSize: 40,
    lineHeight: 44,
    fontWeight: '700',
    letterSpacing: -1.4,
    fontVariant: ['tabular-nums'],
  },
  /* Numerical metadata (ratings, counts, timestamps) */
  code: {
    fontFamily: Fonts.mono,
    fontWeight: Platform.select({ android: '500' }) ?? '400',
    fontSize: 12,
    lineHeight: 17,
    letterSpacing: -0.2,
    fontVariant: ['tabular-nums'],
  },
});
