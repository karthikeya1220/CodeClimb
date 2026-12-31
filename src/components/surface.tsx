import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import type { ReactNode } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Radius, Shadow, type ThemeColors } from '@/constants/theme';
import { useColorSchemePreference, useTheme } from '@/hooks/use-theme';

let liquidGlassProbe: boolean | null = null;
function supportsLiquidGlass(): boolean {
  if (liquidGlassProbe !== null) {
    return liquidGlassProbe;
  }
  if (Platform.OS !== 'ios') {
    liquidGlassProbe = false;
    return false;
  }
  try {
    liquidGlassProbe = isLiquidGlassAvailable();
  } catch {
    liquidGlassProbe = false;
  }
  return liquidGlassProbe;
}

export type CardTone = 'surface' | 'secondary' | 'inverted' | 'highlight' | 'glass';

type CardProps = {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  padded?: boolean;
  tone?: CardTone;
  elevation?: boolean;
  radius?: number;
};

/**
 * Layered-shadow card surface — NO visible borders.
 * Radius scales 12–18px depending on depth; dividers use `1px var(--track)`.
 */
export function Card({
  children,
  style,
  padded = true,
  tone = 'surface',
  elevation = true,
  radius = Radius.xl,
}: CardProps) {
  const theme = useTheme();
  const scheme = useColorSchemePreference();
  const isDark = scheme === 'dark';

  if (tone === 'glass') {
    return (
      <GlassSurface
        radius={radius}
        floating={elevation}
        style={[padded && styles.padded, styles.glassCard, style]}
      >
        {children}
      </GlassSurface>
    );
  }

  return (
    <View
      style={[
        styles.card,
        { borderRadius: radius },
        toneStyle(theme, tone, isDark),
        padded && styles.padded,
        style,
      ]}
    >
      {children}
    </View>
  );
}

function toneStyle(theme: ThemeColors, tone: CardTone, isDark: boolean): ViewStyle {
  const cardShadow = isDark ? Shadow.cardDark : Shadow.card;
  switch (tone) {
    case 'secondary':
      return {
        backgroundColor: theme.backgroundSecondary,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: theme.insetHighlight,
        ...Shadow.soft,
      };
    case 'inverted':
      return {
        backgroundColor: theme.darkSurface,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: 'rgba(255, 255, 255, 0.10)',
        ...Shadow.cardDark,
      };
    case 'highlight':
      return {
        backgroundColor: theme.elevated,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: theme.insetHighlight,
        ...cardShadow,
      };
    default:
      return {
        backgroundColor: theme.backgroundElement,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: theme.insetHighlight,
        ...cardShadow,
      };
  }
}

type GlassSurfaceProps = {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  radius?: number;
  floating?: boolean;
};

/**
 * Floating translucent surface (used for bottom capsule navigation).
 * Layered shadow + subtle specular top highlight, zero heavy border.
 */
export function GlassSurface({
  children,
  style,
  radius = Radius.sheet,
  floating,
}: GlassSurfaceProps) {
  const theme = useTheme();
  const scheme = useColorSchemePreference();
  const native = supportsLiquidGlass();
  const surface = [
    styles.glass,
    { borderRadius: radius },
    scheme === 'dark' ? Shadow.cardDark : floating ? Shadow.float : Shadow.glass,
    style,
  ];

  if (native) {
    return <GlassView style={surface}>{children}</GlassView>;
  }

  return (
    <View
      style={[
        ...surface,
        {
          backgroundColor: theme.glassSurface,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: theme.glassHighlight,
        },
      ]}
    >
      {children}
    </View>
  );
}

/** 1px `--track` divider — never a visible border color. */
export function Divider({ inset = 0, style }: { inset?: number; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();

  return (
    <View style={[styles.divider, { backgroundColor: theme.track, marginLeft: inset }, style]} />
  );
}

const styles = StyleSheet.create({
  card: {
    overflow: 'hidden',
  },
  glassCard: {
    overflow: 'hidden',
  },
  padded: {
    padding: 16,
  },
  glass: {
    overflow: 'hidden',
  },
  divider: {
    height: 1,
    width: '100%',
  },
});
