/**
 * CodeClimb design tokens.
 *
 * The palette is dark-first: `Colors.dark` is the canonical set that every
 * screen is designed against, and `Colors.light` mirrors it with the same keys
 * so `useTheme()` can be swapped at runtime without touching component code.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  dark: {
    text: '#F5F7FA',
    background: '#0A0C10',
    backgroundElement: '#14171D',
    backgroundSelected: '#1F242D',
    border: '#252B35',
    textSecondary: '#9AA4B2',
    textMuted: '#6B7280',
    accent: '#4F8CFF',
    accentMuted: '#16233B',
    success: '#31C48D',
    warning: '#F5A524',
    danger: '#F04438',
    easy: '#31C48D',
    medium: '#F5A524',
    hard: '#F04438',
    leetcode: '#FFA116',
    codeforces: '#2AA3E0',
    codechef: '#FF9F1C',
  },
  light: {
    text: '#0A0C10',
    background: '#F6F7F9',
    backgroundElement: '#FFFFFF',
    backgroundSelected: '#ECEEF2',
    border: '#E3E6EB',
    textSecondary: '#5A6472',
    textMuted: '#8A94A6',
    accent: '#2563EB',
    accentMuted: '#E6EDFF',
    success: '#12A66A',
    warning: '#B26A00',
    danger: '#D92D20',
    easy: '#12A66A',
    medium: '#B26A00',
    hard: '#D92D20',
    leetcode: '#C77700',
    codeforces: '#1173A8',
    codechef: '#C26A00',
  },
};

export type ThemeColors = typeof Colors.dark;
export type ThemeColor = keyof typeof Colors.dark & keyof typeof Colors.light;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const Radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  pill: 999,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 720;

/** Expands `#RRGGBB` to `rgba(...)` so tokens can be used as translucent tints. */
export function withAlpha(hex: string, alpha: number): string {
  const value = hex.replace('#', '');
  const normalized =
    value.length === 3
      ? value
          .split('')
          .map((char) => char + char)
          .join('')
      : value;
  const number = Number.parseInt(normalized, 16);
  const red = (number >> 16) & 255;
  const green = (number >> 8) & 255;
  const blue = number & 255;
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}
