import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { PressableScale } from './pressable-scale';

import { Shadow } from '@/constants/theme';
import { useColorSchemePreference, useTheme } from '@/hooks/use-theme';

type CircleButtonProps = {
  children: ReactNode;
  onPress: () => void;
  size?: number;
  disabled?: boolean;
  accessibilityLabel: string;
  /** Optional dark/accent filled circle (like the floating `+` button). */
  variant?: 'neutral' | 'accent';
};

/**
 * 38–46px sculpted circular button:
 * Subtle 6px-style top inset highlight + soft drop shadow, never flat fill.
 */
export function CircleButton({
  children,
  onPress,
  size = 40,
  disabled,
  accessibilityLabel,
  variant = 'neutral',
}: CircleButtonProps) {
  const theme = useTheme();
  const isDark = useColorSchemePreference() === 'dark';

  const bg =
    variant === 'accent' ? theme.primaryBg : isDark ? theme.elevated : theme.backgroundElement;

  const shadow = isDark ? Shadow.circleDark : Shadow.circle;

  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      pressedScale={0.93}
      hitSlop={size < 44 ? Math.ceil((44 - size) / 2) : undefined}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: Boolean(disabled) }}
      style={[
        styles.button,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: bg,
          borderTopWidth: variant === 'accent' ? 0 : 1,
          borderTopColor: theme.insetHighlight,
          opacity: disabled ? 0.45 : 1,
        },
        shadow,
      ]}
    >
      <View style={styles.inner}>{children}</View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  inner: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
