import { Check, Clock, Trash2 } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { useTheme } from '@/hooks/use-theme';
import { hapticImpact, hapticSuccess, hapticWarning } from '@/utils/haptics';

const THRESHOLD = 74;

type SwipeRowProps = {
  children: ReactNode;
  onSwipeRight?: () => void;
  onSwipeLeft?: () => void;
  leftActionMode?: 'snooze' | 'delete';
  enabled?: boolean;
};

/**
 * Native spring-driven swipe row:
 * - Swipe right past threshold -> triggers `onSwipeRight` (green Check reveal).
 * - Swipe left past threshold -> triggers `onSwipeLeft` (Snooze or Delete reveal).
 */
export function SwipeRow({
  children,
  onSwipeRight,
  onSwipeLeft,
  leftActionMode = 'delete',
  enabled = true,
}: SwipeRowProps) {
  const theme = useTheme();
  const tx = useSharedValue(0);

  const handleRight = () => {
    hapticSuccess();
    onSwipeRight?.();
  };

  const handleLeft = () => {
    if (leftActionMode === 'delete') {
      hapticWarning();
    } else {
      hapticImpact();
    }
    onSwipeLeft?.();
  };

  const pan = Gesture.Pan()
    .enabled(enabled && (Boolean(onSwipeRight) || Boolean(onSwipeLeft)))
    .activeOffsetX([-14, 14])
    .failOffsetY([-10, 10])
    .onUpdate((e) => {
      const clamped = Math.max(
        onSwipeLeft ? -110 : 0,
        Math.min(onSwipeRight ? 110 : 0, e.translationX),
      );
      tx.set(clamped);
    })
    .onEnd(() => {
      if (tx.get() >= THRESHOLD && onSwipeRight) {
        scheduleOnRN(handleRight);
      } else if (tx.get() <= -THRESHOLD && onSwipeLeft) {
        scheduleOnRN(handleLeft);
      }
      tx.set(
        withSpring(0, { duration: 320, dampingRatio: 0.82, reduceMotion: ReduceMotion.System }),
      );
    });

  const fgStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.get() }],
  }));

  const rightBgStyle = useAnimatedStyle(() => ({
    opacity: tx.get() > 8 ? Math.min(1, tx.get() / THRESHOLD) : 0,
  }));

  const leftBgStyle = useAnimatedStyle(() => ({
    opacity: tx.get() < -8 ? Math.min(1, -tx.get() / THRESHOLD) : 0,
  }));

  return (
    <View style={styles.wrap}>
      {onSwipeRight ? (
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            styles.bg,
            styles.bgLeft,
            { backgroundColor: theme.success },
            rightBgStyle,
          ]}
          pointerEvents="none"
        >
          <Check size={16} color="#FFFFFF" strokeWidth={2.5} />
        </Animated.View>
      ) : null}

      {onSwipeLeft ? (
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            styles.bg,
            styles.bgRight,
            { backgroundColor: leftActionMode === 'snooze' ? theme.warning : theme.danger },
            leftBgStyle,
          ]}
          pointerEvents="none"
        >
          {leftActionMode === 'snooze' ? (
            <Clock size={16} color="#FFFFFF" strokeWidth={2.2} />
          ) : (
            <Trash2 size={16} color="#FFFFFF" strokeWidth={2.2} />
          )}
        </Animated.View>
      ) : null}

      <GestureDetector gesture={pan}>
        <Animated.View style={[styles.fg, fgStyle]}>{children}</Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'relative',
    overflow: 'hidden',
    borderRadius: 12,
  },
  bg: {
    justifyContent: 'center',
    paddingHorizontal: 18,
    borderRadius: 12,
  },
  bgLeft: {
    alignItems: 'flex-start',
  },
  bgRight: {
    alignItems: 'flex-end',
  },
  fg: {
    borderRadius: 12,
  },
});
