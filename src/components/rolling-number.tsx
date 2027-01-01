import { useEffect, useRef, useState } from 'react';
import { type StyleProp, type TextStyle } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { ThemedText, type ThemedTextProps } from './themed-text';

type RollingNumberProps = {
  value: number;
  suffix?: string;
  prefix?: string;
  durationMs?: number;
  variant?: ThemedTextProps['variant'];
  themeColor?: ThemedTextProps['themeColor'];
  style?: StyleProp<TextStyle>;
};

/**
 * Smoothly interpolates integer metrics (e.g. `0 → 248`) with tabular numerals
 * so switching timeframes or completing a problem feels alive and crisp.
 */
export function RollingNumber({
  value,
  suffix = '',
  prefix = '',
  durationMs = 420,
  variant = 'title',
  themeColor = 'text',
  style,
}: RollingNumberProps) {
  const [display, setDisplay] = useState(() => Math.round(value));
  const prevRef = useRef(Math.round(value));
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const start = prevRef.current;
    const end = Math.round(value);
    prevRef.current = end;

    if (start === end || durationMs <= 0 || reduceMotion) {
      setDisplay(end);
      return;
    }

    let raf = 0;
    const startedAt = Date.now();
    const tick = () => {
      const t = Math.min(1, (Date.now() - startedAt) / durationMs);
      // Cubic ease-out
      const eased = 1 - Math.pow(1 - t, 3);
      const next = Math.round(start + (end - start) * eased);
      setDisplay(next);
      if (t < 1) {
        raf = requestAnimationFrame(tick);
      }
    };
    raf = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(raf);
  }, [value, durationMs, reduceMotion]);

  return (
    <ThemedText
      variant={variant}
      themeColor={themeColor}
      style={[{ fontVariant: ['tabular-nums'] }, style]}
    >
      {prefix}
      {display}
      {suffix}
    </ThemedText>
  );
}
