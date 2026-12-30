import { StyleSheet, View } from 'react-native';

import { ThemedText } from './themed-text';

import { Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type ProgressBarProps = {
  value: number;
  max: number;
  color?: string;
  height?: number;
  label?: string;
  trailingLabel?: string;
};

/**
 * Hairline track with a single ink fill. Labels sit above the track so the
 * bar itself stays uncluttered and the numbers keep their tabular alignment.
 */
export function ProgressBar({
  value,
  max,
  color,
  height = 6,
  label,
  trailingLabel,
}: ProgressBarProps) {
  const theme = useTheme();
  const safeMax = max <= 0 ? 1 : max;
  const ratio = Math.min(Math.max(value / safeMax, 0), 1);

  return (
    <View style={styles.wrap}>
      {label || trailingLabel ? (
        <View style={styles.meta}>
          {label ? (
            <ThemedText variant="small" themeColor="textSecondary" style={styles.flex1}>
              {label}
            </ThemedText>
          ) : (
            <View style={styles.flex1} />
          )}
          {trailingLabel ? (
            <ThemedText variant="smallBold" themeColor="text">
              {trailingLabel}
            </ThemedText>
          ) : null}
        </View>
      ) : null}
      <View
        style={[
          styles.track,
          { height, backgroundColor: theme.backgroundSelected, borderRadius: Radius.pill },
        ]}
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: safeMax, now: Math.round(ratio * safeMax) }}
      >
        <View
          style={[
            styles.fill,
            {
              width: `${Math.round(ratio * 100)}%`,
              backgroundColor: color ?? theme.accent,
              borderRadius: Radius.pill,
            },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 7,
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8,
  },
  flex1: {
    flex: 1,
  },
  track: {
    width: '100%',
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
  },
});
