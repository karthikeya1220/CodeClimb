import { Platform, StyleSheet, Text, type TextProps } from 'react-native';

import { Fonts, ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type ThemedTextVariant =
  | 'display'
  | 'title'
  | 'subtitle'
  | 'heading'
  | 'default'
  | 'small'
  | 'smallBold'
  | 'label'
  | 'metric'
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

const styles = StyleSheet.create({
  display: {
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '600',
    letterSpacing: -0.7,
  },
  title: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '600',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '600',
    letterSpacing: -0.3,
    fontVariant: ['tabular-nums'],
  },
  metric: {
    fontSize: 22,
    lineHeight: 26,
    fontWeight: '600',
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
  },
  heading: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '500',
    letterSpacing: -0.1,
  },
  default: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400',
  },
  small: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '400',
  },
  smallBold: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  label: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    letterSpacing: 0,
  },
  code: {
    fontFamily: Fonts.mono,
    fontWeight: Platform.select({ android: '500' }) ?? '400',
    fontSize: 12,
    lineHeight: 17,
    fontVariant: ['tabular-nums'],
  },
});
