import type { ReactNode } from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

const PRESS_EASE = Easing.bezier(0.23, 1, 0.32, 1);

export type PressableScaleProps = Omit<PressableProps, 'style'> & {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Layout style applied to the outer Pressable (e.g. `flex: 1` in rows). */
  containerStyle?: StyleProp<ViewStyle>;
  /** Target scale while pressed; defaults to tactile 0.97. */
  pressedScale?: number;
};

/**
 * UI-thread tactile press feedback (`scale: 0.97`, 110ms strong ease-out).
 * Degrades cleanly under system Reduced Motion using Reanimated's native flag.
 */
export function PressableScale({
  children,
  style,
  containerStyle,
  pressedScale = 0.97,
  onPressIn,
  onPressOut,
  disabled,
  ...rest
}: PressableScaleProps) {
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() }],
  }));

  return (
    <Pressable
      disabled={disabled}
      pressRetentionOffset={8}
      style={containerStyle}
      onPressIn={(event) => {
        if (!disabled) {
          scale.set(
            withTiming(pressedScale, {
              duration: 110,
              easing: PRESS_EASE,
              reduceMotion: ReduceMotion.System,
            }),
          );
        }
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        scale.set(
          withTiming(1, {
            duration: 150,
            easing: PRESS_EASE,
            reduceMotion: ReduceMotion.System,
          }),
        );
        onPressOut?.(event);
      }}
      {...rest}
    >
      <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>
    </Pressable>
  );
}
