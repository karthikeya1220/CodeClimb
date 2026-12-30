import { StyleSheet, View } from 'react-native';

import { ThemedText } from './themed-text';

import { Colors, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { PlatformId } from '@/types';

const LABELS: Record<PlatformId, string> = {
  leetcode: 'LeetCode',
  codeforces: 'Codeforces',
  codechef: 'CodeChef',
};

type PlatformBadgeProps = {
  platform: PlatformId;
  size?: 'sm' | 'md';
  /** Renders on the inverted dark surface with lightened type. */
  onDark?: boolean;
};

/**
 * Quiet developer-grade platform indicator: 6px colored dot + neutral label.
 * Avoids heavy bordered pill soup so cards and list rows stay calm and scannable.
 */
export function PlatformBadge({ platform, size = 'md', onDark = false }: PlatformBadgeProps) {
  const theme = useTheme();
  const color = onDark ? Colors.dark[platform] : theme[platform];

  return (
    <View style={styles.badge}>
      <View
        style={[
          styles.dot,
          { backgroundColor: color },
          size === 'sm' ? styles.dotSm : styles.dotMd,
        ]}
      />
      <ThemedText
        variant={size === 'sm' ? 'smallBold' : 'heading'}
        themeColor={onDark ? 'inverseSecondary' : size === 'sm' ? 'textSecondary' : 'text'}
        style={styles.label}
        numberOfLines={1}
      >
        {LABELS[platform]}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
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
  label: {
    includeFontPadding: false,
  },
});
