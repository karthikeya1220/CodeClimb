import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from './themed-text';

import { Hairline, Radius, Shadow, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type FilterChipProps = {
  label: string;
  selected: boolean;
  onPress: () => void;
  /** Optional leading dot (platform identity) rendered before the label. */
  dot?: string;
  leading?: ReactNode;
  accessibilityLabel?: string;
};

/**
 * Monochrome filter chip. Unselected chips sit flat against the canvas;
 * the selected chip lifts to a white surface with a hairline and soft shadow —
 * the same lift Apple uses for segmented selections.
 */
export function FilterChip({
  label,
  selected,
  onPress,
  dot,
  leading,
  accessibilityLabel,
}: FilterChipProps) {
  const theme = useTheme();

  return (
    <Pressable
      onPress={onPress}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.chip,
        selected
          ? {
              backgroundColor: theme.backgroundElement,
              borderColor: theme.borderStrong,
              ...Shadow.soft,
            }
          : { backgroundColor: theme.backgroundSecondary, borderColor: 'transparent' },
        pressed && styles.pressed,
      ]}
    >
      {dot ? <View style={[styles.dot, { backgroundColor: dot }]} /> : null}
      {leading}
      <ThemedText
        variant="smallBold"
        style={{ color: selected ? theme.text : theme.textSecondary }}
        numberOfLines={1}
      >
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one + 2,
    paddingVertical: 7,
    paddingHorizontal: 13,
    borderRadius: Radius.pill,
    borderWidth: Hairline,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  pressed: {
    opacity: 0.62,
  },
});
