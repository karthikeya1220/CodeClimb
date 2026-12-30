import { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { Hairline, Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * Content-shaped placeholder used while data loads. The pulse honours the
 * system "reduce motion" setting by falling back to a static block.
 */
function usePulse(): Animated.Value {
  const [value] = useState(() => new Animated.Value(0.55));
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (!cancelled) setReduceMotion(enabled);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (reduceMotion) {
      value.setValue(0.7);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(value, { toValue: 1, duration: 720, useNativeDriver: true }),
        Animated.timing(value, { toValue: 0.55, duration: 720, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduceMotion, value]);

  return value;
}

type SkeletonProps = {
  width?: number | `${number}%`;
  height?: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
};

export function Skeleton({
  width = '100%',
  height = 14,
  radius = Radius.xs,
  style,
}: SkeletonProps) {
  const theme = useTheme();
  const opacity = usePulse();

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.block,
        {
          width,
          height,
          borderRadius: radius,
          backgroundColor: theme.backgroundSecondary,
          opacity,
        },
        style,
      ]}
    />
  );
}

/** Two or three stacked text lines of decreasing width. */
export function SkeletonText({ lines = 3 }: { lines?: number }) {
  const widths: `${number}%`[] = ['92%', '78%', '56%', '64%'];

  return (
    <View style={styles.stack}>
      {Array.from({ length: lines }, (_, index) => (
        <Skeleton key={index} width={widths[index % widths.length]} height={12} />
      ))}
    </View>
  );
}

/** Row-shaped skeleton matching the list surface. */
export function SkeletonRows({ rows = 3, height = 72 }: { rows?: number; height?: number }) {
  const theme = useTheme();

  return (
    <View
      style={[
        styles.rows,
        {
          backgroundColor: theme.backgroundElement,
          borderColor: theme.border,
          borderRadius: Radius.lg,
        },
      ]}
    >
      {Array.from({ length: rows }, (_, index) => (
        <View
          key={index}
          style={[
            styles.row,
            index > 0 && { borderTopWidth: Hairline, borderTopColor: theme.divider },
          ]}
        >
          <View style={styles.rowInner}>
            <Skeleton width="58%" height={13} />
            <Skeleton width="36%" height={11} />
          </View>
          <Skeleton width={44} height={22} radius={Radius.pill} />
        </View>
      ))}
    </View>
  );
}

/** Inline shimmer used for a single metric or stat block. */
export function SkeletonMetric() {
  return (
    <View style={styles.stack}>
      <Skeleton width={64} height={10} />
      <Skeleton width={92} height={22} radius={Radius.sm} />
      <Skeleton width={74} height={11} />
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    overflow: 'hidden',
  },
  stack: {
    gap: 8,
  },
  rows: {
    borderWidth: Hairline,
    overflow: 'hidden',
  },
  row: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  rowInner: {
    flex: 1,
    gap: 8,
  },
});
