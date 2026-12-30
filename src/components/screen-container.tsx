import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from './themed-text';

import { FloatingTabBarSpace, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type ScreenContainerProps = {
  /** Editorial page title. Omit when passing a fully custom `header`. */
  title?: string;
  /** Micro label set above the title (dates, context, counts). */
  eyebrow?: string;
  subtitle?: string;
  trailing?: ReactNode;
  /** Replaces the default title block entirely (flagship screens). */
  header?: ReactNode;
  children: ReactNode;
  scroll?: boolean;
  /** Adds the extra bottom padding a floating tab bar needs. */
  tabBarSpace?: boolean;
  contentContainerStyle?: StyleProp<ViewStyle>;
};

export function ScreenContainer({
  title,
  eyebrow,
  subtitle,
  trailing,
  header,
  children,
  scroll = true,
  tabBarSpace = false,
  contentContainerStyle,
}: ScreenContainerProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const bottomPadding = insets.bottom + (tabBarSpace ? FloatingTabBarSpace : Spacing.five);

  const inner = (
    <View style={[styles.content, contentContainerStyle]}>
      {header ??
        (title ? (
          <View style={styles.header}>
            <View style={styles.headerText}>
              {eyebrow ? (
                <ThemedText variant="eyebrow" themeColor="textMuted">
                  {eyebrow}
                </ThemedText>
              ) : null}
              <ThemedText variant="hero">{title}</ThemedText>
              {subtitle ? (
                <ThemedText variant="small" themeColor="textSecondary">
                  {subtitle}
                </ThemedText>
              ) : null}
            </View>
            {trailing}
          </View>
        ) : null)}
      {children}
    </View>
  );

  return (
    <View
      style={[styles.root, { backgroundColor: theme.background, paddingTop: insets.top }]}
      testID="screen-root"
    >
      {scroll ? (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPadding }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {inner}
        </ScrollView>
      ) : (
        <View style={[styles.scroll, { paddingBottom: bottomPadding }]}>{inner}</View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
  },
  scroll: {
    flex: 1,
    width: '100%',
    maxWidth: MaxContentWidth,
  },
  scrollContent: {
    paddingHorizontal: Spacing.gutter,
    paddingTop: Spacing.two,
  },
  content: {
    gap: Spacing.section,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.three,
    paddingTop: Spacing.three,
  },
  headerText: {
    flex: 1,
    gap: Spacing.half,
  },
});
