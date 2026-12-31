import { StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { ThemedText } from './themed-text';

import { useTheme } from '@/hooks/use-theme';

export interface DonutSegment {
  label: string;
  value: number;
  color: string;
}

type FocusDonutProps = {
  segments: DonutSegment[];
  size?: number;
};

/**
 * Multi-ring segmented donut inspired by the reference Insights/Library cards:
 * Concentric rounded arcs for Easy / Medium / Hard paired with right-aligned
 * tabular percentages.
 */
export function FocusDonut({ segments, size = 104 }: FocusDonutProps) {
  const theme = useTheme();
  const total = Math.max(
    1,
    segments.reduce((sum, s) => sum + Math.max(0, s.value), 0),
  );
  const center = size / 2;
  const strokeWidth = 6.5;
  const ringGap = 4;

  return (
    <View style={styles.row}>
      <View style={{ width: size, height: size }}>
        <Svg width={size} height={size}>
          {segments.map((seg, idx) => {
            const radius = center - strokeWidth / 2 - idx * (strokeWidth + ringGap);
            if (radius <= 6) return null;
            const circumference = 2 * Math.PI * radius;
            const pct = Math.min(1, Math.max(0, seg.value) / total);
            const dashOffset = circumference * (1 - pct);
            return (
              <Circle
                key={seg.label}
                cx={center}
                cy={center}
                r={radius}
                stroke={theme.track}
                strokeWidth={strokeWidth}
                fill="none"
              />
            );
          })}
          {segments.map((seg, idx) => {
            const radius = center - strokeWidth / 2 - idx * (strokeWidth + ringGap);
            if (radius <= 6 || seg.value <= 0) return null;
            const circumference = 2 * Math.PI * radius;
            const pct = Math.min(1, Math.max(0, seg.value) / total);
            const dashOffset = circumference * (1 - pct);
            return (
              <Circle
                key={`${seg.label}-fill`}
                cx={center}
                cy={center}
                r={radius}
                stroke={seg.color}
                strokeWidth={strokeWidth}
                strokeLinecap="round"
                strokeDasharray={`${circumference} ${circumference}`}
                strokeDashoffset={dashOffset}
                fill="none"
                transform={`rotate(-90 ${center} ${center})`}
              />
            );
          })}
        </Svg>
      </View>

      <View style={styles.legend}>
        {segments.map((seg) => {
          const pct = Math.round((Math.max(0, seg.value) / total) * 100);
          return (
            <View key={seg.label} style={styles.legendRow}>
              <View style={styles.legendLeft}>
                <View style={[styles.dot, { backgroundColor: seg.color }]} />
                <ThemedText variant="smallBold">{seg.label}</ThemedText>
              </View>
              <ThemedText variant="smallBold" themeColor="text">
                {pct}%
              </ThemedText>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 20,
  },
  legend: {
    flex: 1,
    gap: 10,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  legendLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
});
