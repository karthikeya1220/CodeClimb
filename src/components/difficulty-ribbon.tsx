import { StyleSheet, View } from 'react-native';

import { ThemedText } from './themed-text';

import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type DifficultyRibbonProps = {
  easy: number;
  medium: number;
  hard: number;
  total: number;
};

/**
 * Single proportional ribbon visualizing Easy / Medium / Hard share,
 * paired with a quiet aligned numeric legend beneath.
 */
export function DifficultyRibbon({ easy, medium, hard, total }: DifficultyRibbonProps) {
  const theme = useTheme();
  const denom = Math.max(total, easy + medium + hard, 1);

  return (
    <View style={styles.wrap}>
      <View
        style={[styles.track, { backgroundColor: theme.backgroundSelected }]}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`Difficulty split: ${easy} Easy, ${medium} Medium, ${hard} Hard`}
      >
        {easy > 0 ? (
          <View style={[styles.seg, { flex: easy / denom, backgroundColor: theme.easy }]} />
        ) : null}
        {medium > 0 ? (
          <View style={[styles.seg, { flex: medium / denom, backgroundColor: theme.medium }]} />
        ) : null}
        {hard > 0 ? (
          <View style={[styles.seg, { flex: hard / denom, backgroundColor: theme.hard }]} />
        ) : null}
      </View>

      <View style={styles.legend}>
        <LegendItem color={theme.easy} label="Easy" count={easy} />
        <LegendItem color={theme.medium} label="Medium" count={medium} />
        <LegendItem color={theme.hard} label="Hard" count={hard} />
      </View>
    </View>
  );
}

function LegendItem({ color, label, count }: { color: string; label: string; count: number }) {
  return (
    <View style={styles.item}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <ThemedText variant="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedText variant="smallBold">{count}</ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 10,
  },
  track: {
    height: 6,
    borderRadius: Radius.pill,
    overflow: 'hidden',
    flexDirection: 'row',
    gap: 2,
  },
  seg: {
    height: '100%',
    borderRadius: Radius.pill,
  },
  legend: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
});
