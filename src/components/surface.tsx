import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import type { ReactNode } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Hairline, Radius, Shadow, type ThemeColors } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * Native Liquid Glass is iOS 26+ only, and the module may be absent on older
 * dev clients — probe once, defensively, and fall back to a translucent solid
 * surface so glass never becomes a readability or crash risk.
 */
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

export type CardTone = 'surface' | 'secondary' | 'inverted' | 'highlight';

type CardProps = {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Vertical padding; set to 0 when the card hosts its own rows. */
  padded?: boolean;
  tone?: CardTone;
  elevation?: boolean;
};

/**
 * The default content surface: predominantly solid, one hairline border,
 * no nested cards. `inverted` is the single dark emphasis surface used for
 * the one prominent action per screen.
 */
export function Card({ children, style, padded = true, tone = 'surface', elevation }: CardProps) {
  const theme = useTheme();

  return (
    <View
      style={[
        styles.card,
        toneStyle(theme, tone),
        padded && styles.padded,
        elevation && Shadow.soft,
        style,
      ]}
    >
      {children}
    </View>
  );
}

function toneStyle(theme: ThemeColors, tone: CardTone): ViewStyle {
  switch (tone) {
    case 'secondary':
      return {
        backgroundColor: theme.backgroundSecondary,
        borderWidth: Hairline,
        borderColor: theme.border,
      };
    case 'inverted':
      return { backgroundColor: theme.darkSurface };
    case 'highlight':
      return {
        backgroundColor: theme.backgroundElement,
        borderWidth: Hairline,
        borderColor: theme.borderStrong,
        ...Shadow.soft,
      };
    default:
      return {
        backgroundColor: theme.backgroundElement,
        borderWidth: Hairline,
        borderColor: theme.border,
      };
  }
}

type GlassSurfaceProps = {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  radius?: number;
  /** Adds the floating shadow used for bars that sit above content. */
  floating?: boolean;
};

/**
 * Selective glass: native Liquid Glass when the platform offers it, otherwise
 * a translucent solid with a fine border. Use only for floating navigation,
 * overlays and contextual controls — never for long-form content.
 */
export function GlassSurface({ children, style, radius = Radius.lg, floating }: GlassSurfaceProps) {
  const theme = useTheme();
  const native = supportsLiquidGlass();
  const surface = [styles.glass, { borderRadius: radius }, floating && Shadow.float, style];

  // Native Liquid Glass only when the OS and the module both report support;
  // every other case is a plain View wearing the same translucent treatment,
  // so the bar can never render as an empty or crashing native view.
  if (native) {
    return <GlassView style={surface}>{children}</GlassView>;
  }

  return (
    <View
      style={[...surface, { backgroundColor: theme.glassSurface, borderColor: theme.glassBorder }]}
    >
      {children}
    </View>
  );
}

/** Hairline separator, optionally inset from the leading edge. */
export function Divider({ inset = 0, style }: { inset?: number; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();

  return (
    <View style={[styles.divider, { backgroundColor: theme.divider, marginLeft: inset }, style]} />
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.lg,
    overflow: 'hidden',
  },
  padded: {
    padding: 16,
  },
  glass: {
    borderWidth: Hairline,
    overflow: 'hidden',
  },
  divider: {
    height: Hairline,
    width: '100%',
  },
});
