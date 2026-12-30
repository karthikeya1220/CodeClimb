import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';

import { ThemedText } from './themed-text';

import { Hairline, Radius, Spacing, withAlpha } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type StatCardProps = {
  label: string;
  value: string;
  hint?: string;
  icon?: LucideIcon;
  /** Defaults to the ink accent. */
  iconColor?: string;
  style?: StyleProp<ViewStyle>;
};

/**
 * Headline number on a quiet secondary surface. The label is wide-tracked,
 * the value is tabular, the hint stays subordinate — a deliberate hierarchy
 * instead of a decorative KPI box.
 */
export function StatCard({ label, value, hint, icon: Icon, iconColor, style }: StatCardProps) {
  const theme = useTheme();
  const tint = iconColor ?? theme.accent;

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.backgroundSecondary, borderColor: theme.border },
        style,
      ]}
    >
      <View style={styles.head}>
        <ThemedText variant="eyebrow" themeColor="textMuted" numberOfLines={1}>
          {label}
        </ThemedText>
        {Icon ? (
          <View style={[styles.iconChip, { backgroundColor: withAlpha(tint, 0.14) }]}>
            <Icon size={14} color={tint} strokeWidth={2} />
          </View>
        ) : null}
      </View>
      <ThemedText variant="display" style={styles.value}>
        {value}
      </ThemedText>
      {hint ? (
        <ThemedText variant="small" themeColor="textSecondary" numberOfLines={1}>
          {hint}
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    minWidth: 0,
    borderWidth: Hairline,
    borderRadius: Radius.lg,
    padding: Spacing.three,
    gap: Spacing.one,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  iconChip: {
    width: 26,
    height: 26,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  value: {
    marginTop: Spacing.half,
  },
});
