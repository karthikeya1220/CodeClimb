/**
 * CodeClimb design tokens — Sculpted Mobile UI System.
 *
 * Derived directly from the reference design:
 * - Font family: Inter Tight (400 Regular / 500 Medium / 600 SemiBold).
 * - Cards: 12–18px radius with layered soft drop shadows instead of borders.
 * - Buttons: 38–46px circular with subtle inset top highlight + soft drop shadow.
 * - Dividers: 1px `--track`, never a visible border color.
 * - Light mode: warm off-white stone (#F3F2EE) + pure lifted surfaces.
 * - Dark mode: warm obsidian (#121210) + raised charcoal surfaces (#1D1D1A).
 */

import '@/global.css';

import { Platform, StyleSheet, type ViewStyle } from 'react-native';

export const Colors = {
  dark: {
    /* Surfaces */
    background: '#121210',
    backgroundElement: '#1D1D1A',
    backgroundSelected: '#282723',
    backgroundSecondary: '#181815',
    elevated: '#242420',
    darkSurface: '#242420',

    /* Core semantic tokens matching spec.
     * AA-checked against background #121210 (≥4.5:1). */
    text: '#F4F3EF',
    textSecondary: '#8E8D86',
    textMuted: '#85847D',
    muted: '#8E8D86',
    strong: '#DCDAD3',
    track: '#292824',

    /* Structural lines (kept minimal; dividers use `track`) */
    border: 'rgba(255, 255, 255, 0.04)',
    borderStrong: 'rgba(255, 255, 255, 0.09)',
    divider: '#292824',

    /* Identity */
    accent: '#F4F3EF',
    accentBlue: '#4F7CFF',
    accentMuted: 'rgba(244, 243, 239, 0.10)',
    primaryBg: '#F4F3EF',
    primaryText: '#121210',

    /* Inset button highlight + glass capsule */
    insetHighlight: 'rgba(255, 255, 255, 0.13)',
    glassSurface: 'rgba(29, 29, 26, 0.92)',
    glassBorder: 'rgba(255, 255, 255, 0.07)',
    glassHighlight: 'rgba(255, 255, 255, 0.14)',
    backdrop: 'rgba(8, 8, 8, 0.44)',
    scrim: 'rgba(8, 8, 8, 0.56)',

    /* Inverse text */
    inverse: '#121210',
    inverseSecondary: 'rgba(18, 18, 16, 0.72)',
    inverseMuted: 'rgba(18, 18, 16, 0.52)',

    /* Semantic & data visualization */
    success: '#55C17B',
    warning: '#D98E4E',
    danger: '#DF7A6D',
    easy: '#55C17B',
    medium: '#D98E4E',
    hard: '#A6A49C',
    leetcode: '#D98E4E',

    /* Heatmap ramp (low -> high) */
    heat0: '#232724',
    heat1: '#1E4C32',
    heat2: '#257647',
    heat3: '#36B064',
    heat4: '#68DF94',
  },
  light: {
    /* Surfaces */
    background: '#F3F2EE',
    backgroundElement: '#FBFAF7',
    backgroundSelected: '#EAE8E2',
    backgroundSecondary: '#ECEBE6',
    elevated: '#FFFFFF',
    darkSurface: '#181816',

    /* Core semantic tokens matching spec.
     * AA-checked against background #F3F2EE and track #EAE8E2 (≥4.5:1). */
    text: '#181816',
    textSecondary: '#5F5D57',
    textMuted: '#67655F',
    muted: '#66645E',
    strong: '#2E2D2A',
    track: '#EAE8E2',

    /* Structural lines (kept minimal; dividers use `track`) */
    border: 'rgba(24, 24, 22, 0.04)',
    borderStrong: 'rgba(24, 24, 22, 0.09)',
    divider: '#EAE8E2',

    /* Identity */
    accent: '#3F6DF6',
    accentBlue: '#3F6DF6',
    accentMuted: 'rgba(63, 109, 246, 0.10)',
    primaryBg: '#181816',
    primaryText: '#FFFFFF',

    /* Inset button highlight + glass capsule */
    insetHighlight: 'rgba(255, 255, 255, 0.95)',
    glassSurface: 'rgba(251, 250, 247, 0.92)',
    glassBorder: 'rgba(255, 255, 255, 0.85)',
    glassHighlight: 'rgba(255, 255, 255, 0.98)',
    backdrop: 'rgba(24, 24, 22, 0.24)',
    scrim: 'rgba(24, 24, 22, 0.40)',

    /* Inverse text */
    inverse: '#FFFFFF',
    inverseSecondary: 'rgba(255, 255, 255, 0.78)',
    inverseMuted: 'rgba(255, 255, 255, 0.56)',

    /* Semantic & data visualization */
    success: '#2EA15E',
    warning: '#D98245',
    danger: '#C95448',
    easy: '#2EA15E',
    medium: '#D98245',
    hard: '#434340',
    leetcode: '#D98245',

    /* Heatmap ramp (low -> high) */
    heat0: '#E8E9E4',
    heat1: '#BDE7C8',
    heat2: '#6BD08B',
    heat3: '#2AA65B',
    heat4: '#1D7D44',
  },
};

export type ThemeColors = typeof Colors.dark;
export type ThemeColor = keyof typeof Colors.dark & keyof typeof Colors.light;

/** True-black OLED sub-theme layered over Dark mode for late-night sessions. */
export const OledColors: ThemeColors = {
  ...Colors.dark,
  background: '#000000',
  backgroundElement: '#0E0E0F',
  backgroundSelected: '#171719',
  backgroundSecondary: '#080809',
  elevated: '#141416',
  darkSurface: '#141416',
  track: '#1D1D20',
  divider: '#1D1D20',
  border: 'rgba(255, 255, 255, 0.06)',
  borderStrong: 'rgba(255, 255, 255, 0.12)',
  glassSurface: 'rgba(12, 12, 14, 0.94)',
  glassBorder: 'rgba(255, 255, 255, 0.09)',
  heat0: '#16181A',
};

export const Fonts = {
  regular: 'InterTight_400Regular',
  medium: 'InterTight_500Medium',
  semiBold: 'InterTight_600SemiBold',
  sans: 'InterTight_400Regular',
  serif: 'InterTight_400Regular',
  rounded: 'InterTight_500Medium',
  mono: Platform.select({
    ios: 'ui-monospace',
    default: 'monospace',
    web: 'var(--font-mono)',
  }),
};

/** Spacing scale — 4px base rhythm. */
export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 20,
  five: 28,
  six: 56,
  gutter: 18,
  section: 24,
  block: 20,
  stack: 12,
} as const;

/** Card radii: 12–18px depending on depth. */
export const Radius = {
  xs: 6,
  sm: 10,
  md: 12,
  lg: 15,
  xl: 18,
  sheet: 30,
  pill: 999,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 72 }) ?? 0;
export const MaxContentWidth = 640;
export const FloatingTabBarSpace = 112;
export const Hairline = StyleSheet.hairlineWidth;

/**
 * Layered drop shadows — NO borders.
 * Cards float softly on the stone/obsidian canvas with realistic depth.
 */
export const Shadow = {
  soft: Platform.select<ViewStyle>({
    ios: {
      shadowColor: '#181816',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.045,
      shadowRadius: 8,
    },
    android: { elevation: 2 },
    web: {
      boxShadow: '0 1px 2px rgba(24,24,22,0.04), 0 6px 18px rgba(24,24,22,0.045)',
    } as ViewStyle,
    default: {},
  }) as ViewStyle,
  card: Platform.select<ViewStyle>({
    ios: {
      shadowColor: '#181816',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.06,
      shadowRadius: 14,
    },
    android: { elevation: 3 },
    web: {
      boxShadow:
        'inset 0 1px 0 rgba(255,255,255,0.85), 0 1px 3px rgba(24,24,22,0.045), 0 8px 24px rgba(24,24,22,0.055)',
    } as ViewStyle,
    default: {},
  }) as ViewStyle,
  cardDark: Platform.select<ViewStyle>({
    ios: {
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.32,
      shadowRadius: 16,
    },
    android: { elevation: 4 },
    web: {
      boxShadow:
        'inset 0 1px 0 rgba(255,255,255,0.07), 0 2px 6px rgba(0,0,0,0.34), 0 10px 26px rgba(0,0,0,0.28)',
    } as ViewStyle,
    default: {},
  }) as ViewStyle,
  circle: Platform.select<ViewStyle>({
    ios: {
      shadowColor: '#181816',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.08,
      shadowRadius: 10,
    },
    android: { elevation: 3 },
    web: {
      boxShadow:
        'inset 0 6px 8px rgba(255,255,255,0.85), inset 0 -1px 2px rgba(24,24,22,0.05), 0 3px 10px rgba(24,24,22,0.08)',
    } as ViewStyle,
    default: {},
  }) as ViewStyle,
  circleDark: Platform.select<ViewStyle>({
    ios: {
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.38,
      shadowRadius: 10,
    },
    android: { elevation: 4 },
    web: {
      boxShadow:
        'inset 0 6px 8px rgba(255,255,255,0.09), inset 0 -1px 2px rgba(0,0,0,0.3), 0 4px 12px rgba(0,0,0,0.42)',
    } as ViewStyle,
    default: {},
  }) as ViewStyle,
  glass: Platform.select<ViewStyle>({
    ios: {
      shadowColor: '#181816',
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.08,
      shadowRadius: 22,
    },
    android: { elevation: 6 },
    web: {
      boxShadow:
        'inset 0 1px 0 rgba(255,255,255,0.9), 0 2px 8px rgba(24,24,22,0.06), 0 14px 36px rgba(24,24,22,0.09)',
    } as ViewStyle,
    default: {},
  }) as ViewStyle,
  float: Platform.select<ViewStyle>({
    ios: {
      shadowColor: '#181816',
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.11,
      shadowRadius: 26,
    },
    android: { elevation: 8 },
    web: {
      boxShadow:
        'inset 0 1px 0 rgba(255,255,255,0.92), 0 4px 14px rgba(24,24,22,0.08), 0 16px 40px rgba(24,24,22,0.12)',
    } as ViewStyle,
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
