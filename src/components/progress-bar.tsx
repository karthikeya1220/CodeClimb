import { StyleSheet, View } from 'react-native';

import { ThemedText } from './themed-text';

import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type ProgressBarProps = {
  value: number;
  max?: number;
  /** Fill color. Defaults to the accent token. */
  color?: string;
  height?: number;
  /** Left-hand label shown above the track. */
  label?: string;
  /** Right-hand label shown above the track, e.g. "3/5". */
  trailingLabel?: string;
};

/** Determinate progress track with optional labels on both ends. */
export function ProgressBar({
  value,
  max = 100,
  color,
  height = 8,
  label,
  trailingLabel,
}: ProgressBarProps) {
  const theme = useTheme();
  const safeMax = max > 0 ? max : 1;
  const ratio = Math.min(Math.max(value / safeMax, 0), 1);
  const percent = Math.round(ratio * 100);

  return (
    <View style={styles.wrap}>
      {label || trailingLabel ? (
        <View style={styles.labels}>
          {label ? (
            <ThemedText variant="small" themeColor="textSecondary">
              {label}
            </ThemedText>
          ) : (
            <View />
          )}
          {trailingLabel ? <ThemedText variant="smallBold">{trailingLabel}</ThemedText> : null}
        </View>
      ) : null}
      <View
        style={[
          styles.track,
          { height, borderRadius: height / 2, backgroundColor: theme.backgroundSelected },
        ]}
      >
        <View
          style={{
            width: `${percent}%`,
            height,
            borderRadius: height / 2,
            backgroundColor: color ?? theme.accent,
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: Spacing.two,
  },
  labels: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  track: {
    width: '100%',
    overflow: 'hidden',
    borderRadius: Radius.pill,
  },
});
