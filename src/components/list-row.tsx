import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type ListRowProps = {
  leading?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  /** Second line of metadata rendered under the subtitle. */
  meta?: ReactNode;
  trailing?: ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  /** Draws a hairline above the row (all rows but the first). */
  divider?: boolean;
  accessibilityRole?: 'button' | 'link' | 'text' | 'checkbox';
  accessibilityLabel?: string;
  accessibilityState?: Record<string, unknown>;
  children?: ReactNode;
};

/**
 * The workhorse row: leading glyph, stacked text, trailing control.
 * Used inside `Card` (with `padded={false}`) so grouped rows read as one
 * continuous list instead of a stack of separate boxes.
 */
export function ListRow({
  leading,
  title,
  subtitle,
  meta,
  trailing,
  onPress,
  disabled,
  divider,
  accessibilityRole = onPress ? 'button' : 'text',
  accessibilityLabel,
  accessibilityState,
  children,
}: ListRowProps) {
  const theme = useTheme();

  const body = (
    <>
      {leading ? <View style={styles.leading}>{leading}</View> : null}
      <View style={styles.text}>
        {title}
        {subtitle ? <View style={styles.subtitle}>{subtitle}</View> : null}
        {meta ? <View style={styles.meta}>{meta}</View> : null}
        {children}
      </View>
      {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
    </>
  );

  const rowStyle = [
    styles.row,
    divider && { borderTopWidth: 1, borderTopColor: theme.track },
    disabled && styles.disabled,
  ];

  if (onPress && !disabled) {
    return (
      <Pressable
        onPress={onPress}
        pressRetentionOffset={8}
        accessibilityRole={accessibilityRole as 'button'}
        accessibilityLabel={accessibilityLabel}
        accessibilityState={accessibilityState as never}
        style={({ pressed }) => [rowStyle, pressed && styles.pressed]}
      >
        {body}
      </Pressable>
    );
  }

  return (
    <View
      style={rowStyle}
      accessibilityRole={accessibilityRole as 'text'}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityState as never}
    >
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    minHeight: 58,
  },
  leading: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    flex: 1,
    gap: 3,
    minWidth: 0,
  },
  subtitle: {
    gap: 2,
  },
  meta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.two,
    marginTop: 2,
  },
  trailing: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 4,
    maxWidth: '45%',
  },
  pressed: {
    opacity: 0.6,
  },
  disabled: {
    opacity: 0.45,
  },
});
