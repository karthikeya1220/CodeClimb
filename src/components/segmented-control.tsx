import { StyleSheet, View } from 'react-native';

import { PressableScale } from './pressable-scale';
import { ThemedText } from './themed-text';

import { Radius, Shadow } from '@/constants/theme';
import { useColorSchemePreference, useTheme } from '@/hooks/use-theme';
import { hapticTick } from '@/utils/haptics';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

type SegmentedControlProps<T extends string> = {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel?: string;
};

/**
 * Floating pill segmented control matching the reference Insights/Messages
 * screens (`Week / Month / Year`): layered shadow on active pill, zero borders.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
}: SegmentedControlProps<T>) {
  const theme = useTheme();
  const isDark = useColorSchemePreference() === 'dark';

  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      style={[styles.track, { backgroundColor: theme.track }]}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <PressableScale
            key={option.value}
            onPress={() => {
              if (!selected) hapticTick();
              onChange(option.value);
            }}
            pressedScale={0.96}
            containerStyle={styles.slot}
            hitSlop={{ top: 4, bottom: 4 }}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={option.label}
            style={[
              styles.segment,
              selected && [
                { backgroundColor: isDark ? theme.backgroundElement : theme.primaryBg },
                isDark ? Shadow.circleDark : Shadow.soft,
              ],
            ]}
          >
            <ThemedText
              variant="smallBold"
              numberOfLines={1}
              style={{
                color: selected ? (isDark ? theme.text : '#FFFFFF') : theme.muted,
              }}
            >
              {option.label}
            </ThemedText>
          </PressableScale>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    borderRadius: Radius.pill,
    padding: 3,
    gap: 2,
  },
  slot: {
    flex: 1,
  },
  segment: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: Radius.pill,
    minHeight: 36,
  },
});
