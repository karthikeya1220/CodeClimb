import { StyleSheet, View } from 'react-native';

import { ThemedText } from './themed-text';

import { Radius, Spacing, withAlpha } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Difficulty } from '@/types';

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
};

type DifficultyPillProps = {
  difficulty: Difficulty;
  size?: 'sm' | 'md';
};

/** Difficulty chip shared by the Practice list and the Upsolve queue. */
export function DifficultyPill({ difficulty, size = 'md' }: DifficultyPillProps) {
  const theme = useTheme();
  const color = theme[difficulty];
  const small = size === 'sm';

  return (
    <View
      style={[
        styles.pill,
        small ? styles.pillSm : styles.pillMd,
        { backgroundColor: withAlpha(color, 0.15) },
      ]}
    >
      <ThemedText variant="smallBold" style={[styles.label, small && styles.labelSm, { color }]}>
        {DIFFICULTY_LABEL[difficulty]}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    borderRadius: Radius.sm,
    alignSelf: 'flex-start',
  },
  pillMd: {
    paddingVertical: Spacing.half,
    paddingHorizontal: Spacing.two,
  },
  pillSm: {
    paddingVertical: 1,
    paddingHorizontal: Spacing.one + Spacing.half,
  },
  label: {
    fontSize: 12,
    lineHeight: 16,
  },
  labelSm: {
    fontSize: 11,
    lineHeight: 14,
  },
});
