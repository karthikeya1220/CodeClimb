import { StyleSheet, View } from 'react-native';

import { ThemedText } from './themed-text';

import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { PlatformId } from '@/types';

const LABELS: Record<PlatformId, string> = {
  leetcode: 'LeetCode',
};

type PlatformBadgeProps = {
  platform?: PlatformId;
  size?: 'sm' | 'md';
};

/** Quiet LeetCode indicator: 6px identity dot + label. */
export function PlatformBadge({ platform = 'leetcode', size = 'md' }: PlatformBadgeProps) {
  const theme = useTheme();
  const color = theme[platform];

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
