import type { BottomTabBarProps } from 'expo-router/tabs';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { GlassSurface } from './surface';
import { ThemedText } from './themed-text';

import { Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * Floating glass tab bar.
 *
 * A single translucent capsule sits above the safe area so content scrolls
 * beneath it, exactly like the system tab bar. Selection is expressed with
 * weight, contrast and a soft halo — no colour, no badges, no dividers.
 */
export function GlassTabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  insets,
}: BottomTabBarProps) {
  const theme = useTheme();

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { bottom: Math.max(insets.bottom, 8) + 8 }]}
    >
      <GlassSurface radius={Radius.sheet} floating style={styles.bar}>
        <View style={styles.row} accessibilityRole="tablist">
          {state.routes.map((route, index) => {
            const focused = state.index === index;
            const options = descriptors[route.key]?.options;
            if (!options) {
              return null;
            }

            const rawLabel = options.tabBarLabel;
            const label = typeof rawLabel === 'string' ? rawLabel : (options.title ?? route.name);
            const color = focused ? theme.text : theme.textMuted;
            const icon = options.tabBarIcon?.({ focused, color, size: 22 });

            return (
              <TabButton
                key={route.key}
                focused={focused}
                label={label}
                icon={icon}
                onPress={() => {
                  const event = emitter.emit({
                    type: 'tabPress',
                    target: route.key,
                    canPreventDefault: true,
                  });
                  if (!focused && !event.defaultPrevented) {
                    navigateToTab(route.key);
                  }
                }}
              />
            );
          })}
        </View>
      </GlassSurface>
    </View>
  );
}

function TabButton({
  focused,
  label,
  icon,
  onPress,
}: {
  focused: boolean;
  label: string;
  icon?: ReactNode;
  onPress: () => void;
}) {
  const theme = useTheme();

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={label}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <View style={[styles.halo, focused && { backgroundColor: theme.accentMuted }]}>{icon}</View>
      <ThemedText
        variant="label"
        style={{
          color: focused ? theme.text : theme.textMuted,
          fontWeight: focused ? '600' : '500',
          fontSize: 11,
          letterSpacing: -0.1,
        }}
        numberOfLines={1}
      >
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 14,
    right: 14,
  },
  bar: {
    borderRadius: Radius.sheet,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingVertical: 8,
    minHeight: 58,
  },
  button: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingVertical: 4,
    minHeight: 46,
  },
  halo: {
    width: 46,
    height: 27,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
});
