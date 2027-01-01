import { StyleSheet, View } from 'react-native';

import { ThemedText } from './themed-text';

import type { DailyActivityPoint } from '@/analytics/engine';
import { useTheme } from '@/hooks/use-theme';

type ActivityHeatmapProps = {
  series: DailyActivityPoint[];
  subtitle?: string;
};

/**
 * Rounded-square green commit heatmap grid directly modeled after the
 * reference Activity card (`Less □□□□ More`).
 */
export function ActivityHeatmap({ series, subtitle }: ActivityHeatmapProps) {
  const theme = useTheme();
  const ramp = [theme.heat0, theme.heat1, theme.heat2, theme.heat3, theme.heat4];

  const colorFor = (count: number) => {
    if (count <= 0) return ramp[0];
    if (count === 1) return ramp[1];
    if (count === 2) return ramp[2];
    if (count === 3) return ramp[3];
    return ramp[4];
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <ThemedText variant="small" themeColor="textSecondary">
          Submissions
        </ThemedText>
        {subtitle ? (
          <ThemedText variant="small" themeColor="textMuted">
            {subtitle}
          </ThemedText>
        ) : null}
      </View>

      <View
        style={styles.grid}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`Activity heatmap: ${series.map((p) => `${p.label} ${p.uniqueSolved}`).join(', ')}`}
      >
        {series.map((point) => (
          <View key={point.dateKey} style={styles.cellCol}>
            <View style={[styles.cell, { backgroundColor: colorFor(point.uniqueSolved) }]} />
            <ThemedText variant="eyebrow" themeColor="textMuted" style={styles.dayLabel}>
              {point.label}
            </ThemedText>
          </View>
        ))}
      </View>

      <View style={styles.legendRow}>
        <ThemedText variant="eyebrow" themeColor="textMuted">
          Less
        </ThemedText>
        <View style={styles.legendSquares}>
          {ramp.map((bg, i) => (
            <View key={i} style={[styles.legendSq, { backgroundColor: bg }]} />
          ))}
        </View>
        <ThemedText variant="eyebrow" themeColor="textMuted">
          More
        </ThemedText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  grid: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  cellCol: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
  },
  cell: {
    width: '100%',
    aspectRatio: 1,
    maxWidth: 20,
    borderRadius: 5,
  },
  dayLabel: {
    fontSize: 10,
    lineHeight: 12,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 5,
  },
  legendSquares: {
    flexDirection: 'row',
    gap: 3,
  },
  legendSq: {
    width: 9,
    height: 9,
    borderRadius: 2.5,
  },
});
