import { router } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { Timer } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

import { PressableScale } from './pressable-scale';
import { GlassSurface } from './surface';

import { Fonts, Shadow } from '@/constants/theme';
import { useColorSchemePreference, useTheme } from '@/hooks/use-theme';
import { useTodayKey } from '@/hooks/use-today-key';
import { useReviewStore } from '@/store/review';
import { hapticImpact, hapticTick } from '@/utils/haptics';

const CAPSULE_PAD = 6;
const INDICATOR_RADIUS = 26;
const CAPSULE_RADIUS = INDICATOR_RADIUS + CAPSULE_PAD; // exact concentric (better-ui)
const INDICATOR_HEIGHT = 52;
const SPRING_CONFIG = {
  damping: 20,
  stiffness: 240,
  mass: 0.75,
  reduceMotion: ReduceMotion.System,
};

/**
 * Floating sculpted dock:
 * - Concentric glass capsule (`outerRadius = innerRadius + padding`).
 * - UI-thread spring-animated sliding active pill (respects Reduced Motion).
 * - High-contrast active & inactive states in Light, Dark, and OLED Midnight.
 * - Visible concise labels matching accessible names (WCAG 2.2 AA).
 * - Detached circular Focus Mode quick-launch button beside the capsule.
 */
export function GlassTabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  insets,
}: BottomTabBarProps) {
  const theme = useTheme();
  const isDark = useColorSchemePreference() === 'dark';
  const [rowWidth, setRowWidth] = useState(0);

  const reviewItems = useReviewStore((store) => store.items);
  const todayKey = useTodayKey();
  const dueReviewCount = reviewItems.filter(
    (item) => !item.done && item.dueDate <= todayKey,
  ).length;

  const tabCount = state.routes.length;
  const innerWidth = Math.max(0, rowWidth - CAPSULE_PAD * 2);
  const slotWidth = tabCount > 0 ? innerWidth / tabCount : 0;

  const indicatorX = useSharedValue(0);

  useEffect(() => {
    if (slotWidth <= 0) return;
    indicatorX.set(withSpring(state.index * slotWidth, SPRING_CONFIG));
  }, [state.index, slotWidth, indicatorX]);

  const indicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: indicatorX.get() }],
    width: slotWidth,
  }));

  const activeBg = isDark ? '#F4F3EF' : theme.accentBlue;
  const fabBg = isDark ? '#F4F3EF' : '#181816';
  const fabIcon = isDark ? '#121210' : '#FFFFFF';
  const dockEdge = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(24,24,22,0.08)';

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { bottom: Math.max(insets.bottom, 10) + 6 }]}
    >
      <View style={styles.dockRow} pointerEvents="box-none">
        <GlassSurface
          radius={CAPSULE_RADIUS}
          floating
          style={[styles.bar, { borderWidth: 1, borderColor: dockEdge }]}
        >
          <View
            style={styles.row}
            accessibilityRole="tablist"
            onLayout={(e) => setRowWidth(e.nativeEvent.layout.width)}
          >
            {/* Spring-animated sliding active pill */}
            {slotWidth > 0 ? (
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.activePill,
                  { backgroundColor: activeBg },
                  isDark ? Shadow.circleDark : Shadow.soft,
                  indicatorStyle,
                ]}
              />
            ) : null}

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
                  badgeCount={route.name === 'practice' ? dueReviewCount : 0}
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

        {/* Detached sculpted quick-launch button for Focus Mode */}
        <PressableScale
          onPress={() => {
            hapticImpact();
            router.push('/focus');
          }}
          pressedScale={0.92}
          accessibilityRole="button"
          accessibilityLabel="Start Focus Mode"
          style={[
            styles.fab,
            { backgroundColor: fabBg, borderColor: dockEdge },
            isDark ? Shadow.circleDark : Shadow.float,
          ]}
        >
          <Timer size={21} color={fabIcon} strokeWidth={2} />
        </PressableScale>
      </View>
    </View>
  );
}

function TabButton({
  focused,
  label,
  badgeCount = 0,
  renderIcon,
  onPress,
}: {
  focused: boolean;
  label: string;
  badgeCount?: number;
  renderIcon?: (props: { focused: boolean; color: string; size: number }) => ReactNode;
  onPress: () => void;
}) {
  const theme = useTheme();
  const isDark = useColorSchemePreference() === 'dark';

  // High-contrast pairs meeting WCAG 2.2 AA in Light, Dark, and OLED Midnight
  const color = focused ? (isDark ? '#121210' : '#FFFFFF') : isDark ? '#B4B3AB' : '#4F4E49';
  const badgeBackground = focused ? (isDark ? '#121210' : '#FFFFFF') : theme.danger;
  const badgeForeground = focused ? (isDark ? '#FFFFFF' : theme.accentBlue) : '#FFFFFF';

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={
        badgeCount > 0 ? `${label}, ${badgeCount} review${badgeCount === 1 ? '' : 's'} due` : label
      }
      style={({ pressed }) => [styles.tabSlot, pressed && styles.pressed]}
    >
      <View style={styles.iconWrap} importantForAccessibility="no-hide-descendants">
        {renderIcon?.({
          focused,
          color,
          size: 19,
        })}
        {badgeCount > 0 ? (
          <View style={[styles.badge, { backgroundColor: badgeBackground }]}>
            <Text style={[styles.badgeText, { color: badgeForeground }]}>
              {badgeCount > 9 ? '9+' : badgeCount}
            </Text>
          </View>
        ) : null}
      </View>
      <Text
        numberOfLines={1}
        style={[
          styles.label,
          {
            color,
            fontFamily: focused ? Fonts.semiBold : Fonts.medium,
            fontWeight: focused ? '600' : '500',
          },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
  },
  dockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    width: '100%',
    maxWidth: 460,
  },
  bar: {
    flex: 1,
    borderRadius: CAPSULE_RADIUS,
  },
  row: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    padding: CAPSULE_PAD,
    minHeight: INDICATOR_HEIGHT + CAPSULE_PAD * 2,
  },
  activePill: {
    position: 'absolute',
    top: CAPSULE_PAD,
    left: CAPSULE_PAD,
    height: INDICATOR_HEIGHT,
    borderRadius: INDICATOR_RADIUS,
  },
  tabSlot: {
    flex: 1,
    height: INDICATOR_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    borderRadius: INDICATOR_RADIUS,
    minWidth: 44,
    zIndex: 1,
    ...(Platform.OS === 'web'
      ? {
          outlineOffset: 2,
        }
      : {}),
  },
  iconWrap: {
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -10,
    minWidth: 15,
    height: 15,
    borderRadius: 8,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontSize: 9,
    lineHeight: 11,
    fontFamily: Fonts.semiBold,
    fontWeight: '600',
    includeFontPadding: false,
    fontVariant: ['tabular-nums'],
  },
  label: {
    fontSize: 9.5,
    lineHeight: 11,
    letterSpacing: 0.1,
    includeFontPadding: false,
  },
  fab: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.72,
  },
});
