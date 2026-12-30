import { StyleSheet, View } from 'react-native';

import { ThemedText } from './themed-text';

import { Radius, withAlpha } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Difficulty } from '@/types';

const LABELS: Record<Difficulty, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
};

type DifficultyPillProps = {
  difficulty: Difficulty;
  size?: 'sm' | 'md';
};

export function DifficultyPill({ difficulty, size = 'md' }: DifficultyPillProps) {
  const theme = useTheme();
  const color = theme[difficulty];

  return (
    <View
      style={[
        styles.pill,
        { backgroundColor: withAlpha(color, 0.12) },
        size === 'sm' ? styles.sm : styles.md,
      ]}
    >
      <ThemedText variant="smallBold" style={{ color }}>
        {LABELS[difficulty]}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    alignSelf: 'flex-start',
    borderRadius: Radius.xs,
  },
  sm: {
    paddingVertical: 2,
    paddingHorizontal: 6,
  },
  md: {
    paddingVertical: 3,
    paddingHorizontal: 8,
  },
});
