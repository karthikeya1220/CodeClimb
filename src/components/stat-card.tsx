import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';

import { ThemedText } from './themed-text';

import { Radius, Spacing, withAlpha } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type StatCardProps = {
  label: string;
  value: string;
  hint?: string;
  icon?: LucideIcon;
  /** Defaults to the accent token. */
  iconColor?: string;
  style?: StyleProp<ViewStyle>;
};

/** Compact KPI card used for headline numbers. */
export function StatCard({ label, value, hint, icon: Icon, iconColor, style }: StatCardProps) {
  const theme = useTheme();
  const tint = iconColor ?? theme.accent;

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.backgroundElement, borderColor: theme.border },
        style,
      ]}
    >
      {Icon ? (
        <View style={[styles.iconChip, { backgroundColor: withAlpha(tint, 0.15) }]}>
          <Icon size={16} color={tint} strokeWidth={2.25} />
        </View>
      ) : null}
      <ThemedText variant="label" themeColor="textMuted">
        {label}
      </ThemedText>
      <ThemedText variant="display" style={styles.value}>
        {value}
      </ThemedText>
      {hint ? (
        <ThemedText variant="small" themeColor="textSecondary">
          {hint}
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.lg,
    padding: Spacing.three,
    gap: Spacing.one,
  },
  iconChip: {
    width: 32,
    height: 32,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.two,
  },
  value: {
    marginTop: Spacing.half,
  },
});
