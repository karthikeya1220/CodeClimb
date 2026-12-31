import { StyleSheet, Text, type TextProps } from 'react-native';

import { Fonts, ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type ThemedTextVariant =
  | 'hero'
  | 'section'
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
 * Exact Inter Tight mobile type scale:
 * - Titles:          22/28px SemiBold, -0.7px tracking
 * - Section headers: 19/24px SemiBold,  0.6px tracking
 * - Body/day labels: 14.5/18px Regular, 0.3px tracking
 * - Tabular figures on all numeric metrics & timestamps.
 */
const styles = StyleSheet.create({
  hero: {
    fontFamily: Fonts.semiBold,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '600',
    letterSpacing: -0.7,
  },
  section: {
    fontFamily: Fonts.semiBold,
    fontSize: 19,
    lineHeight: 24,
    fontWeight: '600',
    letterSpacing: 0.6,
  },
  title: {
    fontFamily: Fonts.semiBold,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '600',
    letterSpacing: -0.7,
  },
  display: {
    fontFamily: Fonts.semiBold,
    fontSize: 28,
    lineHeight: 32,
    fontWeight: '600',
    letterSpacing: -0.7,
    fontVariant: ['tabular-nums'],
  },
  subtitle: {
    fontFamily: Fonts.semiBold,
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '600',
    letterSpacing: -0.3,
    fontVariant: ['tabular-nums'],
  },
  heading: {
    fontFamily: Fonts.medium,
    fontSize: 14.5,
    lineHeight: 19,
    fontWeight: '500',
    letterSpacing: -0.15,
  },
  default: {
    fontFamily: Fonts.regular,
    fontSize: 14.5,
    lineHeight: 18,
    fontWeight: '400',
    letterSpacing: 0.3,
  },
  small: {
    fontFamily: Fonts.regular,
    fontSize: 12.5,
    lineHeight: 17,
    fontWeight: '400',
    letterSpacing: 0.15,
  },
  smallBold: {
    fontFamily: Fonts.semiBold,
    fontSize: 12.5,
    lineHeight: 17,
    fontWeight: '600',
    letterSpacing: 0.05,
    fontVariant: ['tabular-nums'],
  },
  label: {
    fontFamily: Fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    letterSpacing: 0.1,
  },
  eyebrow: {
    fontFamily: Fonts.medium,
    fontSize: 11.5,
    lineHeight: 15,
    fontWeight: '500',
    letterSpacing: 0.2,
  },
  metric: {
    fontFamily: Fonts.semiBold,
    fontSize: 20,
    lineHeight: 24,
    fontWeight: '600',
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
  },
  metricLarge: {
    fontFamily: Fonts.semiBold,
    fontSize: 34,
    lineHeight: 38,
    fontWeight: '600',
    letterSpacing: -1.1,
    fontVariant: ['tabular-nums'],
  },
  code: {
    fontFamily: Fonts.mono,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0,
    fontVariant: ['tabular-nums'],
  },
});
