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
  if (Number.isNaN(date.getTime())) {
    return 'unknown';
  }
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function parseOptionalInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  return Number(trimmed);
}

/**
 * Reusable CodeChef card (Home compact + Profile full with manual stats editor).
 *
 * CodeChef has no public unauthenticated JSON API, so CodeClimb intentionally
 * avoids HTML scraping and provides an honest manual-entry fallback persisted
 * locally in SQLite. Ownership always stays `unverified`.
 */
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
            style={({ pressed }) => [styles.linkButton, pressed && styles.pressed]}
          >
            <ThemedText variant="smallBold" themeColor="accent">
              Link username
            </ThemedText>
          </Pressable>
        </View>
        <ThemedText variant="small" themeColor="textSecondary">
          Link your CodeChef username to track your rating, stars, and solved count manually.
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
    if (!authUser) {
      return;
    }
    const ok = await saveManualStats(db, authUser.id, ccAccount.username, {
      rating: parseOptionalInput(rating),
      highestRating: parseOptionalInput(highestRating),
      stars: parseOptionalInput(stars),
      totalSolved: parseOptionalInput(totalSolved),
      globalRank: parseOptionalInput(globalRank),
      countryRank: parseOptionalInput(countryRank),
    });
    if (ok) {
      setEditing(false);
    }
  };

  return (
    <View style={cardStyle}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <PlatformBadge platform="codechef" size="sm" />
          <ThemedText variant="smallBold">@{ccAccount.username}</ThemedText>
        </View>
        {!compact && !editing ? (
          <Pressable
            onPress={openEditor}
            accessibilityLabel="Edit CodeChef stats"
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.editBtn,
              { backgroundColor: theme.backgroundSelected },
              pressed && styles.pressed,
            ]}
          >
            <Pencil size={13} color={theme.text} strokeWidth={2.25} />
            <ThemedText variant="smallBold">{hasSnapshot ? 'Edit' : 'Add stats'}</ThemedText>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.metaRow}>
        <View
          style={[
            styles.pill,
            { backgroundColor: withAlpha(theme.accent, 0.14), borderColor: theme.accent },
          ]}
        >
          <ThemedText variant="smallBold" style={{ color: theme.accent }}>
            Manual entry
          </ThemedText>
        </View>
        <View
          style={[
            styles.pill,
            { backgroundColor: withAlpha(theme.textMuted, 0.12), borderColor: theme.border },
          ]}
        >
          <ThemedText variant="smallBold" themeColor="textMuted">
            Ownership unverified
          </ThemedText>
        </View>
        {hasSnapshot ? (
          <ThemedText variant="small" themeColor="textMuted">
            Updated {formatTime(snapshot.lastUpdatedAt)}
          </ThemedText>
        ) : null}
      </View>

      {error ? (
        <View
          style={[
            styles.notice,
            { backgroundColor: withAlpha(theme.danger, 0.12), borderColor: theme.danger },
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
                placeholder="e.g. 1650"
              />
            </View>
            <View style={styles.halfField}>
              <FormField
                label="Highest"
                value={highestRating}
                onChangeText={setHighestRating}
                keyboardType="number-pad"
                placeholder="e.g. 1720"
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
                placeholder="e.g. 3"
              />
            </View>
            <View style={styles.halfField}>
              <FormField
                label="Total solved"
                value={totalSolved}
                onChangeText={setTotalSolved}
                keyboardType="number-pad"
                placeholder="e.g. 120"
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
      ) : (
        <ThemedText variant="small" themeColor="textSecondary">
          No public unauthenticated JSON API is available for CodeChef.{' '}
          {compact
            ? 'Add your stats manually in Profile.'
            : 'Tap Add stats to record your numbers.'}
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
      <ThemedText variant="subtitle">{value}</ThemedText>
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
    padding: Spacing.three,
    gap: Spacing.two,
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
  linkButton: {
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.two,
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    borderRadius: Radius.pill,
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.two + 2,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.two,
  },
  pill: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.pill,
    paddingVertical: 2,
    paddingHorizontal: Spacing.two,
  },
  notice: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.sm,
    paddingVertical: Spacing.one + 2,
    paddingHorizontal: Spacing.two,
  },
  statsGrid: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  metric: {
    flex: 1,
    gap: 2,
  },
  editor: {
    gap: Spacing.two,
  },
  fieldRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  halfField: {
    flex: 1,
  },
  editorActions: {
    gap: Spacing.two,
  },
  pressed: {
    opacity: 0.7,
  },
});
