/**
 * CodeClimb design tokens — refined graphite dark-first system.
 *
 * Inspired by precision developer instruments (Linear, Raycast):
 * - Quiet neutral graphite surfaces (no muddy navy tints).
 * - Hairline borders via translucent ink (7–10% opacity).
 * - High-contrast off-white primary button on dark.
 * - One restrained accent; platform hues appear only on 6px dots & data bars.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  dark: {
    text: '#F4F4F6',
    textSecondary: '#A1A1AA',
    textMuted: '#71717A',
    background: '#09090B',
    backgroundElement: '#111114',
    backgroundSelected: '#1C1C21',
    border: 'rgba(255, 255, 255, 0.08)',
    borderStrong: 'rgba(255, 255, 255, 0.14)',
    accent: '#5E8BFF',
    accentMuted: 'rgba(94, 139, 255, 0.12)',
    primaryBg: '#F4F4F6',
    primaryText: '#09090B',
    success: '#34D399',
    warning: '#FBBF24',
    danger: '#F87171',
    easy: '#34D399',
    medium: '#FBBF24',
    hard: '#F87171',
    leetcode: '#FFA116',
    codeforces: '#38BDF8',
    codechef: '#E8924C',
  },
  light: {
    text: '#09090B',
    textSecondary: '#52525B',
    textMuted: '#71717A',
    background: '#F7F7F8',
    backgroundElement: '#FFFFFF',
    backgroundSelected: '#EEEEF0',
    border: 'rgba(9, 9, 11, 0.08)',
    borderStrong: 'rgba(9, 9, 11, 0.15)',
    accent: '#2563EB',
    accentMuted: 'rgba(37, 99, 235, 0.09)',
    primaryBg: '#09090B',
    primaryText: '#FFFFFF',
    success: '#059669',
    warning: '#B45309',
    danger: '#DC2626',
    easy: '#059669',
    medium: '#B45309',
    hard: '#DC2626',
    leetcode: '#B45309',
    codeforces: '#0284C7',
    codechef: '#9A3412',
  },
};

export type ThemeColors = typeof Colors.dark;
export type ThemeColor = keyof typeof Colors.dark & keyof typeof Colors.light;

export const Fonts = Platform.select({
  ios: {
    sans: 'system-ui',
    serif: 'ui-serif',
    rounded: 'ui-rounded',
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
  four: 20,
  five: 28,
  six: 56,
} as const;

export const Radius = {
  xs: 6,
  sm: 8,
  md: 12,
  lg: 14,
  xl: 18,
  pill: 999,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 72 }) ?? 0;
export const MaxContentWidth = 680;

/** Expands `#RRGGBB` to `rgba(...)` so tokens can be used as translucent tints. */
export function withAlpha(hex: string, alpha: number): string {
  if (hex.startsWith('rgba(') || hex.startsWith('rgb(')) {
    return hex;
  }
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
