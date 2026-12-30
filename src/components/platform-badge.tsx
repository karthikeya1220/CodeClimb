import { StyleSheet, View } from 'react-native';

import { ThemedText } from './themed-text';

import { Radius, Spacing, withAlpha } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { PlatformId } from '@/types';

export const PLATFORM_LABEL: Record<PlatformId, string> = {
  leetcode: 'LeetCode',
  codeforces: 'Codeforces',
  codechef: 'CodeChef',
};

type PlatformBadgeProps = {
  platform: PlatformId;
  size?: 'sm' | 'md';
};

/** Brand-coloured chip identifying which judge a record belongs to. */
export function PlatformBadge({ platform, size = 'md' }: PlatformBadgeProps) {
  const theme = useTheme();
  const color = theme[platform];
  const small = size === 'sm';

  return (
    <View
      style={[
        styles.chip,
        small ? styles.chipSm : styles.chipMd,
        { backgroundColor: withAlpha(color, 0.15), borderColor: withAlpha(color, 0.32) },
      ]}
    >
      <View style={[styles.dot, { backgroundColor: color }]} />
      <ThemedText variant="smallBold" style={[styles.label, small && styles.labelSm, { color }]}>
        {PLATFORM_LABEL[platform]}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    borderRadius: Radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignSelf: 'flex-start',
  },
  chipMd: {
    paddingVertical: Spacing.half,
    paddingHorizontal: Spacing.two,
  },
  chipSm: {
    paddingVertical: 1,
    paddingHorizontal: Spacing.one + Spacing.half,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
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
