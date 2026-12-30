import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Pencil } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { FormField, PrimaryButton } from '@/components/form-fields';
import { PlatformBadge } from '@/components/platform-badge';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, withAlpha } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { normalizeCodeChefUsername } from '@/platforms/codechef/normalize';
import { useAuthStore } from '@/store/auth';
import { useCodeChefStore } from '@/store/codechef';
import { useDataStore } from '@/store/data';

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'unknown';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function parseOptionalInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return Number(trimmed);
}

export function CodeChefCard({ compact = false }: { compact?: boolean }) {
  const db = useSQLiteContext();
  const theme = useTheme();
  const authUser = useAuthStore((state) => state.user);
  const accounts = useDataStore((state) => state.accounts);
  const ccAccount = accounts.find((account) => account.platform === 'codechef');

  const snapshot = useCodeChefStore((state) => state.snapshot);
  const error = useCodeChefStore((state) => state.error);
  const saveManualStats = useCodeChefStore((state) => state.saveManualStats);

  const [editing, setEditing] = useState(false);
  const [rating, setRating] = useState('');
  const [highestRating, setHighestRating] = useState('');
  const [stars, setStars] = useState('');
  const [totalSolved, setTotalSolved] = useState('');
  const [globalRank, setGlobalRank] = useState('');
  const [countryRank, setCountryRank] = useState('');

  const cardStyle = [
    styles.card,
    { backgroundColor: theme.backgroundElement, borderColor: theme.border },
  ];

  if (!ccAccount) {
    return (
      <View style={cardStyle}>
        <View style={styles.header}>
          <PlatformBadge platform="codechef" size="sm" />
          <Pressable
            onPress={() => router.push('/accounts')}
            accessibilityRole="button"
            style={({ pressed }) => [styles.actionTextBtn, pressed && styles.pressed]}
          >
            <ThemedText variant="smallBold" themeColor="accent">
              Link
            </ThemedText>
          </Pressable>
        </View>
        <ThemedText variant="small" themeColor="textMuted">
          Track rating, stars, and solved count manually (no public unauthenticated JSON API).
        </ThemedText>
      </View>
    );
  }

  const hasSnapshot =
    snapshot !== null && snapshot.usernameKey === normalizeCodeChefUsername(ccAccount.username);

  const openEditor = () => {
    setRating(hasSnapshot && snapshot.rating !== null ? String(snapshot.rating) : '');
    setHighestRating(
      hasSnapshot && snapshot.highestRating !== null ? String(snapshot.highestRating) : '',
    );
    setStars(hasSnapshot && snapshot.stars !== null ? String(snapshot.stars) : '');
    setTotalSolved(
      hasSnapshot && snapshot.totalSolved !== null ? String(snapshot.totalSolved) : '',
    );
    setGlobalRank(hasSnapshot && snapshot.globalRank !== null ? String(snapshot.globalRank) : '');
    setCountryRank(
      hasSnapshot && snapshot.countryRank !== null ? String(snapshot.countryRank) : '',
    );
    setEditing(true);
  };

  const handleSave = async () => {
    if (!authUser) return;
    const ok = await saveManualStats(db, authUser.id, ccAccount.username, {
      rating: parseOptionalInput(rating),
      highestRating: parseOptionalInput(highestRating),
      stars: parseOptionalInput(stars),
      totalSolved: parseOptionalInput(totalSolved),
      globalRank: parseOptionalInput(globalRank),
      countryRank: parseOptionalInput(countryRank),
    });
    if (ok) setEditing(false);
  };

  return (
    <View style={cardStyle}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <PlatformBadge platform="codechef" size="sm" />
          <ThemedText variant="code" themeColor="textMuted" numberOfLines={1}>
            @{ccAccount.username}
          </ThemedText>
        </View>
        {!compact && !editing ? (
          <Pressable
            onPress={openEditor}
            accessibilityLabel="Edit CodeChef stats"
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.syncBtn,
              { backgroundColor: theme.backgroundSelected },
              pressed && styles.pressed,
            ]}
          >
            <Pencil size={12} color={theme.textSecondary} strokeWidth={1.75} />
            <ThemedText variant="smallBold" themeColor="textSecondary">
              {hasSnapshot ? 'Edit' : 'Add'}
            </ThemedText>
          </Pressable>
        ) : null}
      </View>

      {error ? (
        <View
          style={[
            styles.notice,
            { backgroundColor: withAlpha(theme.danger, 0.08), borderLeftColor: theme.danger },
          ]}
          accessibilityRole="alert"
        >
          <ThemedText variant="small" style={{ color: theme.danger }}>
            {error}
          </ThemedText>
        </View>
      ) : null}

      {editing ? (
        <View style={styles.editor}>
          <View style={styles.fieldRow}>
            <View style={styles.halfField}>
              <FormField
                label="Rating"
                value={rating}
                onChangeText={setRating}
                keyboardType="number-pad"
                placeholder="1650"
              />
            </View>
            <View style={styles.halfField}>
              <FormField
                label="Highest"
                value={highestRating}
                onChangeText={setHighestRating}
                keyboardType="number-pad"
                placeholder="1720"
              />
            </View>
          </View>
          <View style={styles.fieldRow}>
            <View style={styles.halfField}>
              <FormField
                label="Stars (1–7)"
                value={stars}
                onChangeText={setStars}
                keyboardType="number-pad"
                placeholder="3"
              />
            </View>
            <View style={styles.halfField}>
              <FormField
                label="Total solved"
                value={totalSolved}
                onChangeText={setTotalSolved}
                keyboardType="number-pad"
                placeholder="120"
              />
            </View>
          </View>
          <View style={styles.fieldRow}>
            <View style={styles.halfField}>
              <FormField
                label="Global rank"
                value={globalRank}
                onChangeText={setGlobalRank}
                keyboardType="number-pad"
                placeholder="Optional"
              />
            </View>
            <View style={styles.halfField}>
              <FormField
                label="Country rank"
                value={countryRank}
                onChangeText={setCountryRank}
                keyboardType="number-pad"
                placeholder="Optional"
              />
            </View>
          </View>
          <View style={styles.editorActions}>
            <PrimaryButton label="Save stats" onPress={() => void handleSave()} />
            <PrimaryButton label="Cancel" variant="ghost" onPress={() => setEditing(false)} />
          </View>
        </View>
      ) : hasSnapshot ? (
        <>
          <View style={styles.statsGrid}>
            <Metric
              label="Rating"
              value={snapshot.rating !== null ? String(snapshot.rating) : '—'}
              hint={snapshot.highestRating !== null ? `Max ${snapshot.highestRating}` : 'Manual'}
            />
            <Metric
              label="Stars"
              value={snapshot.stars !== null ? `${snapshot.stars}★` : '—'}
              hint={
                snapshot.globalRank !== null
                  ? `Global #${snapshot.globalRank.toLocaleString()}`
                  : 'No rank'
              }
            />
            <Metric
              label="Solved"
              value={snapshot.totalSolved !== null ? String(snapshot.totalSolved) : '—'}
              hint={
                snapshot.countryRank !== null
                  ? `Country #${snapshot.countryRank.toLocaleString()}`
                  : 'Manual'
              }
            />
          </View>
          <View style={[styles.footer, { borderTopColor: theme.border }]}>
            <ThemedText variant="small" themeColor="textMuted">
              Manual entry · Ownership unverified
            </ThemedText>
            <ThemedText variant="code" themeColor="textMuted">
              {formatTime(snapshot.lastUpdatedAt)}
            </ThemedText>
          </View>
        </>
      ) : (
        <ThemedText variant="small" themeColor="textMuted">
          Manual entry only. {compact ? 'Edit stats from Profile.' : 'Tap Add to enter your stats.'}
        </ThemedText>
      )}
    </View>
  );
}

function Metric({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <View style={styles.metric}>
      <ThemedText variant="label" themeColor="textMuted">
        {label}
      </ThemedText>
      <ThemedText variant="metric">{value}</ThemedText>
      <ThemedText variant="small" themeColor="textSecondary" numberOfLines={1}>
        {hint}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.lg,
    padding: 14,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    flexShrink: 1,
  },
  actionTextBtn: {
    paddingVertical: 2,
    paddingHorizontal: 6,
  },
  syncBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: Radius.xs,
    paddingVertical: 5,
    paddingHorizontal: 10,
  },
  notice: {
    borderLeftWidth: 2,
    borderRadius: Radius.xs,
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  statsGrid: {
    flexDirection: 'row',
    gap: 12,
  },
  metric: {
    flex: 1,
    gap: 2,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
  },
  editor: {
    gap: 10,
  },
  fieldRow: {
    flexDirection: 'row',
    gap: 10,
  },
  halfField: {
    flex: 1,
  },
  editorActions: {
    gap: Spacing.two,
    paddingTop: 4,
  },
  pressed: {
    opacity: 0.72,
  },
});
