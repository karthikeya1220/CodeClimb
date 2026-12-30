import { useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';

import { ThemedText } from './themed-text';

import { Hairline, Radius, Spacing, withAlpha } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type FormFieldProps = TextInputProps & {
  label: string;
  error?: string | null;
  hint?: string;
  action?: ReactNode;
};

export function FormField({
  label,
  error,
  hint,
  action,
  style,
  onFocus,
  onBlur,
  ...rest
}: FormFieldProps) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);

  const borderColor = error ? theme.danger : focused ? theme.accent : theme.borderStrong;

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
        onFocus={(event) => {
          setFocused(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          onBlur?.(event);
        }}
        {...rest}
        style={[
          styles.input,
          { backgroundColor: theme.backgroundElement, borderColor, color: theme.text },
          focused && styles.inputFocused,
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
        ? withAlpha(theme.danger, 0.1)
        : 'transparent';
  const foreground =
    variant === 'primary' ? theme.primaryText : variant === 'danger' ? theme.danger : theme.text;
  const borderColor =
    variant === 'ghost'
      ? theme.borderStrong
      : variant === 'danger'
        ? withAlpha(theme.danger, 0.24)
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
        pressed && !inactive && styles.pressed,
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
    gap: 7,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  input: {
    borderWidth: Hairline,
    borderRadius: Radius.md,
    paddingHorizontal: 14,
    paddingVertical: 14,
    fontSize: 15,
    letterSpacing: -0.1,
    minHeight: 50,
  },
  inputFocused: {
    shadowColor: '#191919',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 1,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    borderWidth: Hairline,
    borderRadius: Radius.md,
    paddingVertical: 15,
    minHeight: 50,
  },
  buttonDisabled: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.78,
    transform: [{ scale: 0.99 }],
  },
});
