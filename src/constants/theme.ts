/**
 * CodeClimb design tokens — "Soft Modern Luxury".
 *
 * Light-first, monochromatic graphite/silver/warm-white system:
 * - Warm near-white canvas, pure-white primary surfaces, hairline borders.
 * - Ink (#191919) is the single accent: buttons, selection, progress fills.
 * - Platform hues appear only as 6–7px identity dots and thin data bars.
 * - Selective glass (translucent elevated surfaces) for floating navigation,
 *   overlays and one highlighted module per screen — never nested.
 *
 * Every token is semantic; screens must not hardcode hex values.
 */

import '@/global.css';

import { Platform, StyleSheet, type ViewStyle } from 'react-native';

export const Colors = {
  dark: {
    /* Surfaces */
    background: '#121211',
    backgroundElement: '#1B1B1A',
    backgroundSelected: '#262625',
    backgroundSecondary: '#161615',
    elevated: 'rgba(255, 255, 255, 0.06)',
    darkSurface: '#2B2B29',

    /* Type */
    text: '#F3F3F1',
    textSecondary: '#A6A6A1',
    textMuted: '#7C7C77',

    /* Lines */
    border: 'rgba(255, 255, 255, 0.09)',
    borderStrong: 'rgba(255, 255, 255, 0.17)',
    divider: 'rgba(255, 255, 255, 0.07)',

    /* Identity */
    accent: '#F3F3F1',
    accentMuted: 'rgba(243, 243, 241, 0.10)',
    primaryBg: '#F3F3F1',
    primaryText: '#121211',

    /* Glass */
    glassSurface: 'rgba(34, 34, 33, 0.74)',
    glassBorder: 'rgba(255, 255, 255, 0.12)',
    backdrop: 'rgba(10, 10, 10, 0.42)',
    scrim: 'rgba(10, 10, 10, 0.55)',

    /* Type on the inverted (dark) emphasis surface */
    inverse: '#FFFFFF',
    inverseSecondary: 'rgba(255, 255, 255, 0.74)',
    inverseMuted: 'rgba(255, 255, 255, 0.52)',

    /* Status */
    success: '#6FAE8B',
    warning: '#C9A15A',
    danger: '#D4796B',
    easy: '#6FAE8B',
    medium: '#C9A15A',
    hard: '#D4796B',

    /* Platform identity (restrained) */
    leetcode: '#D2A055',
    codeforces: '#7FA9DA',
    codechef: '#D08377',
  },
  light: {
    /* Surfaces */
    background: '#F7F7F5',
    backgroundElement: '#FFFFFF',
    backgroundSelected: '#EFEFEC',
    backgroundSecondary: '#F0F0EE',
    elevated: 'rgba(255, 255, 255, 0.78)',
    darkSurface: '#242424',

    /* Type */
    text: '#191919',
    textSecondary: '#6E6E68',
    textMuted: '#9A9A94',

    /* Lines */
    border: '#E9E9E6',
    borderStrong: '#D8D8D4',
    divider: '#EEEEEC',

    /* Identity */
    accent: '#191919',
    accentMuted: 'rgba(25, 25, 25, 0.055)',
    primaryBg: '#191919',
    primaryText: '#FFFFFF',

    /* Glass */
    glassSurface: 'rgba(252, 252, 250, 0.80)',
    glassBorder: 'rgba(25, 25, 25, 0.07)',
    backdrop: 'rgba(24, 24, 23, 0.30)',
    scrim: 'rgba(24, 24, 23, 0.45)',

    /* Type on the inverted (dark) emphasis surface */
    inverse: '#FFFFFF',
    inverseSecondary: 'rgba(255, 255, 255, 0.74)',
    inverseMuted: 'rgba(255, 255, 255, 0.52)',

    /* Status */
    success: '#4E7C58',
    warning: '#8C6A21',
    danger: '#A4483C',
    easy: '#4E7C58',
    medium: '#8C6A21',
    hard: '#A4483C',

    /* Platform identity (restrained) */
    leetcode: '#A9761B',
    codeforces: '#3E6FA8',
    codechef: '#A4453A',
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

/**
 * Spacing scale — 4px base. `half/one/two/three/four/five/six` are the historic
 * keys used across the app; the semantic aliases express layout intent.
 */
export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 20,
  five: 28,
  six: 56,
  /** Horizontal screen gutter. */
  gutter: 20,
  /** Vertical gap between major sections. */
  section: 30,
  /** Gap inside a section between header and content. */
  block: 24,
  /** Gap between sibling components. */
  stack: 12,
} as const;

export const Radius = {
  xs: 8,
  sm: 10,
  md: 12,
  lg: 16,
  xl: 20,
  sheet: 26,
  pill: 999,
} as const;

/** Reserved so legacy `Radius.xs - 2` maths still yields a sane inner radius. */
export const BottomTabInset = Platform.select({ ios: 50, android: 72 }) ?? 0;
export const MaxContentWidth = 680;

/** Extra scroll padding so floating tab bars never cover the last row. */
export const FloatingTabBarSpace = 84;

/** Hairline width that reads as a crisp 0.5pt line on every density. */
export const Hairline = StyleSheet.hairlineWidth;

/**
 * Soft, low-contrast elevation. Light mode gets a single diffuse shadow;
 * Android uses a small native elevation so cards read as layered paper.
 */
export const Shadow = {
  soft: Platform.select<ViewStyle>({
    ios: {
      shadowColor: '#191919',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.06,
      shadowRadius: 18,
    },
    android: { elevation: 2 },
    default: {},
  }) as ViewStyle,
  float: Platform.select<ViewStyle>({
    ios: {
      shadowColor: '#191919',
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.1,
      shadowRadius: 28,
    },
    android: { elevation: 8 },
    default: {},
  }) as ViewStyle,
} as const;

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
