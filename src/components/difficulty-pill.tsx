import { StyleSheet, View } from 'react-native';

import { ThemedText } from './themed-text';

import { Colors, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Difficulty } from '@/types';

const LABELS: Record<Difficulty, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
};

type DifficultyProps = {
  difficulty: Difficulty;
  size?: 'sm' | 'md';
  /** Renders on the inverted dark surface with lightened type. */
  onDark?: boolean;
};

/**
 * Difficulty reads as a coloured dot plus a tinted label — the same identity
 * grammar as `PlatformBadge`, so lists stay quiet and scannable.
 */
export function DifficultyPill({ difficulty, size = 'md', onDark = false }: DifficultyProps) {
  const theme = useTheme();
  const color = onDark ? Colors.dark[difficulty] : theme[difficulty];

  return (
    <View style={styles.row}>
      <View
        style={[
          styles.dot,
          { backgroundColor: color },
          size === 'sm' ? styles.dotSm : styles.dotMd,
        ]}
      />
      <ThemedText
        variant={size === 'sm' ? 'smallBold' : 'heading'}
        style={{ color }}
        numberOfLines={1}
      >
        {LABELS[difficulty]}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one + 2,
    alignSelf: 'flex-start',
  },
  dot: {
    borderRadius: 999,
  },
  dotSm: {
    width: 6,
    height: 6,
  },
  dotMd: {
    width: 7,
    height: 7,
  },
});
