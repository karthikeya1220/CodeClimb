import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Inbox, RotateCcw, TriangleAlert } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';

import { ThemedText } from './themed-text';

import { Radius, Spacing, withAlpha } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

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

  return (
    <View style={styles.wrap}>
      <View
        style={[
          styles.iconChip,
          { backgroundColor: theme.backgroundElement, borderColor: theme.border },
        ]}
      >
        <Icon size={24} color={theme.textSecondary} strokeWidth={2} />
      </View>
      <ThemedText variant="heading" style={styles.center}>
        {title}
      </ThemedText>
      {description ? (
        <ThemedText variant="small" themeColor="textSecondary" style={styles.center}>
          {description}
        </ThemedText>
      ) : null}
      {actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          style={({ pressed }) => [
            styles.action,
            { backgroundColor: theme.accentMuted, borderColor: theme.border },
            pressed && styles.pressed,
          ]}
        >
          <ThemedText variant="smallBold" style={{ color: theme.accent }}>
            {actionLabel}
          </ThemedText>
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
    <View style={styles.wrap}>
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

  return (
    <View style={styles.wrap}>
      <View
        style={[
          styles.iconChip,
          {
            backgroundColor: withAlpha(theme.danger, 0.14),
            borderColor: withAlpha(theme.danger, 0.3),
          },
        ]}
      >
        <TriangleAlert size={24} color={theme.danger} strokeWidth={2} />
      </View>
      <ThemedText variant="heading" style={styles.center}>
        Something went wrong
      </ThemedText>
      <ThemedText variant="small" themeColor="textSecondary" style={styles.center}>
        {message}
      </ThemedText>
      {onRetry ? (
        <Pressable
          onPress={onRetry}
          style={({ pressed }) => [
            styles.action,
            { backgroundColor: theme.accentMuted, borderColor: theme.border },
            pressed && styles.pressed,
          ]}
        >
          <RotateCcw size={14} color={theme.accent} strokeWidth={2.5} />
          <ThemedText variant="smallBold" style={{ color: theme.accent }}>
            Try again
          </ThemedText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.five,
    paddingHorizontal: Spacing.three,
  },
  iconChip: {
    width: 52,
    height: 52,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.one,
  },
  center: {
    textAlign: 'center',
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    marginTop: Spacing.two,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  pressed: {
    opacity: 0.7,
  },
});
