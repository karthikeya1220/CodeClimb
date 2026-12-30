import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from './themed-text';

import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type ScreenContainerProps = {
  title?: string;
  subtitle?: string;
  /** Rendered on the right side of the title row. */
  trailing?: ReactNode;
  children: ReactNode;
  scroll?: boolean;
  /** Extra spacing appended to the bottom of the scroll content. */
  contentContainerStyle?: StyleProp<ViewStyle>;
};

/**
 * Shared screen shell: status-bar safe area, a centred max-width column that
 * adapts to phone and tablet widths, and consistent page padding.
 */
export function ScreenContainer({
  title,
  subtitle,
  trailing,
  children,
  scroll = true,
  contentContainerStyle,
}: ScreenContainerProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const inner = (
    <View style={[styles.content, contentContainerStyle]}>
      {title ? (
        <View style={styles.header}>
          <View style={styles.headerText}>
            <ThemedText variant="title">{title}</ThemedText>
            {subtitle ? (
              <ThemedText variant="small" themeColor="textSecondary">
                {subtitle}
              </ThemedText>
            ) : null}
          </View>
          {trailing}
        </View>
      ) : null}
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
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {inner}
        </ScrollView>
      ) : (
        <View style={styles.scroll}>{inner}</View>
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
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.six,
  },
  content: {
    gap: Spacing.four,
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
    gap: Spacing.one,
  },
});
