import type { BottomTabBarProps } from 'expo-router/tabs';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { PressableScale } from './pressable-scale';
import { GlassSurface } from './surface';

import { Radius, Shadow } from '@/constants/theme';
import { useColorSchemePreference, useTheme } from '@/hooks/use-theme';
import { hapticTick } from '@/utils/haptics';

/**
 * Reference-accurate floating pill tab bar:
 * - Soft rounded capsule with layered shadow (no heavy border).
 * - Active tab lives inside a crisp 42px circular disc (royal blue in light
 *   mode, warm white in dark mode — exact match to the reference UI!).
 */
export function GlassTabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  insets,
}: BottomTabBarProps) {
  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { bottom: Math.max(insets.bottom, 10) + 6 }]}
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
            const icon = options.tabBarIcon;

            return (
              <TabButton
                key={route.key}
                focused={focused}
                label={label}
                renderIcon={icon}
                onPress={() => {
                  const event = emitter.emit({
                    type: 'tabPress',
                    target: route.key,
                    canPreventDefault: true,
                  });
                  if (!focused && !event.defaultPrevented) {
                    hapticTick();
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
  renderIcon,
  onPress,
}: {
  focused: boolean;
  label: string;
  renderIcon?: (props: { focused: boolean; color: string; size: number }) => ReactNode;
  onPress: () => void;
}) {
  const theme = useTheme();
  const isDark = useColorSchemePreference() === 'dark';

  const activeBg = isDark ? theme.backgroundElement : theme.accentBlue;
  const activeColor = isDark ? theme.text : '#FFFFFF';
  const inactiveColor = theme.strong;

  return (
    <PressableScale
      onPress={onPress}
      pressedScale={0.92}
      containerStyle={styles.tabSlot}
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={label}
      style={styles.button}
    >
      <View
        style={[
          styles.disc,
          focused && [{ backgroundColor: activeBg }, isDark ? Shadow.circleDark : Shadow.circle],
        ]}
      >
        {renderIcon?.({
          focused,
          color: focused ? activeColor : inactiveColor,
          size: 20,
        })}
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 20,
    right: 20,
  },
  bar: {
    borderRadius: Radius.sheet,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: 60,
  },
  tabSlot: {
    flex: 1,
    alignItems: 'center',
  },
  button: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 44,
    minHeight: 44,
  },
  disc: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
