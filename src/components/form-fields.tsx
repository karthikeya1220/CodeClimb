import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';

import { ThemedText } from './themed-text';

import { Radius, Spacing, withAlpha } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type FormFieldProps = TextInputProps & {
  label: string;
  error?: string | null;
  hint?: string;
  action?: ReactNode;
};

export function FormField({ label, error, hint, action, style, ...rest }: FormFieldProps) {
  const theme = useTheme();

  return (
    <View style={styles.field}>
      <View style={styles.labelRow}>
        <ThemedText variant="label" themeColor="textSecondary">
          {label}
        </ThemedText>
        {action}
      </View>
      <TextInput
        accessibilityLabel={label}
        autoCapitalize="none"
        placeholderTextColor={theme.textMuted}
        {...rest}
        style={[
          styles.input,
          {
            backgroundColor: theme.backgroundElement,
            borderColor: error ? theme.danger : theme.borderStrong,
            color: theme.text,
          },
          style,
        ]}
      />
      {error ? (
        <ThemedText variant="small" themeColor="danger" accessibilityRole="alert">
          {error}
        </ThemedText>
      ) : hint ? (
        <ThemedText variant="small" themeColor="textMuted">
          {hint}
        </ThemedText>
      ) : null}
    </View>
  );
}

type PrimaryButtonProps = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  variant?: 'primary' | 'ghost' | 'danger';
  accessibilityLabel?: string;
};

export function PrimaryButton({
  label,
  onPress,
  disabled = false,
  busy = false,
  variant = 'primary',
  accessibilityLabel,
}: PrimaryButtonProps) {
  const theme = useTheme();
  const inactive = disabled || busy;

  const background =
    variant === 'primary'
      ? theme.primaryBg
      : variant === 'danger'
        ? withAlpha(theme.danger, 0.12)
        : theme.backgroundElement;
  const foreground =
    variant === 'primary' ? theme.primaryText : variant === 'danger' ? theme.danger : theme.text;
  const borderColor =
    variant === 'ghost'
      ? theme.borderStrong
      : variant === 'danger'
        ? withAlpha(theme.danger, 0.25)
        : 'transparent';

  return (
    <Pressable
      onPress={onPress}
      disabled={inactive}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: background, borderColor },
        inactive && styles.buttonDisabled,
        pressed && styles.pressed,
      ]}
    >
      {busy ? <ActivityIndicator color={foreground} size="small" /> : null}
      <ThemedText variant="heading" style={{ color: foreground }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  field: {
    gap: 6,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
    fontWeight: '400',
    minHeight: 44,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.sm,
    paddingVertical: 11,
    minHeight: 44,
  },
  buttonDisabled: {
    opacity: 0.45,
  },
  pressed: {
    opacity: 0.82,
    transform: [{ scale: 0.99 }],
  },
});
