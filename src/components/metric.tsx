import { Children, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { ThemedText } from './themed-text';

import { Hairline, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type MetricProps = {
  label: string;
  value: string;
  hint?: ReactNode;
  /** Colour of the value; defaults to primary text. */
  tone?: string;
  align?: 'start' | 'end';
};

/**
 * A single numeric readout: tracked micro-label, tabular value, quiet hint.
 * Values are always `tabular-nums` so columns of numbers line up.
 */
export function Metric({ label, value, hint, tone, align = 'start' }: MetricProps) {
  return (
    <View style={[styles.metric, align === 'end' && styles.alignEnd]}>
      <ThemedText variant="eyebrow" themeColor="textMuted" numberOfLines={1}>
        {label}
      </ThemedText>
      <ThemedText variant="metric" style={tone ? { color: tone } : undefined} numberOfLines={1}>
        {value}
      </ThemedText>
      {hint ? (
        <ThemedText variant="small" themeColor="textSecondary" numberOfLines={1}>
          {hint}
        </ThemedText>
      ) : null}
    </View>
  );
}

type MetricRowProps = {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Draws hairline rules between cells. */
  divided?: boolean;
};

/** Evenly spaced row of `Metric` cells separated by hairline rules. */
export function MetricRow({ children, style, divided = true }: MetricRowProps) {
  const theme = useTheme();
  const cells = Children.toArray(children).filter(Boolean);

  return (
    <View style={[styles.row, style]}>
      {cells.map((child, index) => (
        <View
          key={index}
          style={[
            styles.cell,
            index > 0 &&
              divided && {
                borderLeftWidth: Hairline,
                borderLeftColor: theme.divider,
                paddingLeft: Spacing.three,
              },
          ]}
        >
          {child}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  metric: {
    flex: 1,
    gap: 3,
    minWidth: 0,
  },
  alignEnd: {
    alignItems: 'flex-end',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  cell: {
    flex: 1,
    minWidth: 0,
  },
});
