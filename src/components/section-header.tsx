import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from './themed-text';

import { Spacing } from '@/constants/theme';

type SectionHeaderProps = {
  title: string;
  subtitle?: string;
  trailing?: ReactNode;
};

/**
 * Exact spec section header:
 * Inter Tight 19/24px SemiBold with 0.6px letter spacing.
 */
export function SectionHeader({ title, subtitle, trailing }: SectionHeaderProps) {
  return (
    <View style={styles.row}>
      <View style={styles.text}>
        <ThemedText variant="section">{title}</ThemedText>
        {subtitle ? (
          <ThemedText variant="small" themeColor="muted">
            {subtitle}
          </ThemedText>
        ) : null}
      </View>
      {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: Spacing.two,
    paddingHorizontal: 2,
  },
  text: {
    flex: 1,
    gap: 2,
  },
  trailing: {
    alignItems: 'flex-end',
  },
});
