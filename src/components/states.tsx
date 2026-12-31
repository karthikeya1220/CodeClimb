import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Inbox, RotateCcw, TriangleAlert } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';

import { ThemedText } from './themed-text';

import { Radius, Shadow, Spacing, withAlpha } from '@/constants/theme';
import { useColorSchemePreference, useTheme } from '@/hooks/use-theme';

type EmptyStateProps = {
  title: string;
  description?: string;
  icon?: LucideIcon;
  actionLabel?: string;
  onAction?: () => void;
};

/** Neutral placeholder shown when a list has no content. */
export function EmptyState({
  title,
  description,
  icon: Icon = Inbox,
  actionLabel,
  onAction,
}: EmptyStateProps) {
  const theme = useTheme();
  const isDark = useColorSchemePreference() === 'dark';

  return (
    <View style={styles.wrap}>
      <View style={[styles.iconCircle, { backgroundColor: theme.track }]}>
        <Icon size={22} color={theme.strong} strokeWidth={1.75} />
      </View>
      <ThemedText variant="heading" style={styles.center}>
        {title}
      </ThemedText>
      {description ? (
        <ThemedText variant="small" themeColor="muted" style={styles.center}>
          {description}
        </ThemedText>
      ) : null}
      {actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.action,
            { backgroundColor: theme.backgroundElement },
            isDark ? Shadow.circleDark : Shadow.circle,
            pressed && styles.pressed,
          ]}
        >
          <ThemedText variant="smallBold">{actionLabel}</ThemedText>
        </Pressable>
      ) : null}
    </View>
  );
}

type LoadingStateProps = {
  label?: string;
};

/** Inline loading indicator for async content. */
export function LoadingState({ label = 'Loading…' }: LoadingStateProps) {
  const theme = useTheme();

  return (
    <View style={styles.wrap} accessibilityLiveRegion="polite">
      <ActivityIndicator color={theme.accent} />
      <ThemedText variant="small" themeColor="textSecondary">
        {label}
      </ThemedText>
    </View>
  );
}

type ErrorStateProps = {
  message?: string;
  onRetry?: () => void;
};

/** Failure state with an optional retry affordance. */
export function ErrorState({
  message = 'We could not load this content.',
  onRetry,
}: ErrorStateProps) {
  const theme = useTheme();
  const isDark = useColorSchemePreference() === 'dark';

  return (
    <View style={styles.wrap}>
      <View
        style={[styles.iconCircle, { backgroundColor: withAlpha(theme.danger, 0.12) }]}
        accessibilityRole="alert"
      >
        <TriangleAlert size={22} color={theme.danger} strokeWidth={1.75} />
      </View>
      <ThemedText variant="heading" style={styles.center}>
        Something went wrong
      </ThemedText>
      <ThemedText variant="small" themeColor="muted" style={styles.center}>
        {message}
      </ThemedText>
      {onRetry ? (
        <Pressable
          onPress={onRetry}
          pressRetentionOffset={8}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.action,
            styles.actionWithIcon,
            { backgroundColor: theme.backgroundElement },
            isDark ? Shadow.circleDark : Shadow.circle,
            pressed && styles.pressed,
          ]}
        >
          <RotateCcw size={14} color={theme.strong} strokeWidth={2} />
          <ThemedText variant="smallBold">Try again</ThemedText>
        </Pressable>
      ) : null}
    </View>
  );
}

export type NoticeTone = 'info' | 'warning' | 'error' | 'success';

type NoticeProps = {
  tone?: NoticeTone;
  children: ReactNode;
  icon?: LucideIcon;
};

/**
 * Inline banner for sync, permission and offline states. Tinted backgrounds
 * stay under 10% so colour never dominates the monochrome system.
 */
export function Notice({ tone = 'info', children, icon: Icon }: NoticeProps) {
  const theme = useTheme();
  const color =
    tone === 'error'
      ? theme.danger
      : tone === 'warning'
        ? theme.warning
        : tone === 'success'
          ? theme.success
          : theme.textSecondary;

  return (
    <View
      style={[styles.notice, { backgroundColor: withAlpha(color, 0.09) }]}
      accessibilityRole={tone === 'error' ? 'alert' : 'text'}
    >
      {Icon ? <Icon size={15} color={color} strokeWidth={2} /> : null}
      <View style={styles.noticeBody}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.five,
    paddingHorizontal: Spacing.four,
  },
  iconCircle: {
    width: 52,
    height: 52,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.half,
  },
  center: {
    textAlign: 'center',
    maxWidth: 320,
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one + 2,
    marginTop: Spacing.two,
    paddingVertical: 10,
    paddingHorizontal: Spacing.four,
    borderRadius: Radius.pill,
    minHeight: 40,
  },
  actionWithIcon: {
    paddingLeft: 16, // optical alignment: 2px less on icon side
    paddingRight: 18,
  },
  pressed: {
    opacity: 0.62,
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.two,
    borderRadius: Radius.md,
    paddingVertical: 10,
    paddingHorizontal: Spacing.three,
  },
  noticeBody: {
    flex: 1,
    gap: 2,
  },
});
