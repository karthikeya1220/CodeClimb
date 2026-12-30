import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Check, Pencil, Plug, Trash2, X } from 'lucide-react-native';

import { FormField, PrimaryButton } from '@/components/form-fields';
import { ListRow } from '@/components/list-row';
import { PlatformBadge } from '@/components/platform-badge';
import { ScreenContainer } from '@/components/screen-container';
import { SectionHeader } from '@/components/section-header';
import { Card } from '@/components/surface';
import { ErrorState, LoadingState, Notice } from '@/components/states';
import { ThemedText } from '@/components/themed-text';
import { Hairline, Radius, Spacing, withAlpha } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { validateUsername } from '@/lib/validation';
import { useAuthStore } from '@/store/auth';
import { useCodeChefStore } from '@/store/codechef';
import { useCodeforcesStore } from '@/store/codeforces';
import { useDataStore } from '@/store/data';
import { useLeetCodeStore } from '@/store/leetcode';
import type { PlatformAccount, PlatformId, VerificationStatus } from '@/types';

const PLATFORMS: readonly PlatformId[] = ['leetcode', 'codeforces', 'codechef'];

const STATUS_COPY: Record<VerificationStatus, { label: string; tone: 'muted' | 'good' | 'bad' }> = {
  unverified: { label: 'Unverified', tone: 'muted' },
  verified: { label: 'Verified', tone: 'good' },
  sync_error: { label: 'Sync issue', tone: 'bad' },
};

/**
 * Account management: add, edit and disconnect linked platform usernames.
 *
 * Every account starts `unverified` — entering a username never marks it
 * verified (the server enforces this too).
 */
export default function AccountsScreen() {
  const db = useSQLiteContext();
  const theme = useTheme();
  const accounts = useDataStore((state) => state.accounts);
  const status = useDataStore((state) => state.status);
  const fromCache = useDataStore((state) => state.fromCache);
  const unsyncedCount = useDataStore((state) => state.unsyncedCount);
  const error = useDataStore((state) => state.error);
  const load = useDataStore((state) => state.load);
  const saveAccount = useDataStore((state) => state.saveAccount);
  const disconnectAccount = useDataStore((state) => state.disconnectAccount);
  const clearCodeforcesCache = useCodeforcesStore((state) => state.clearCache);
  const clearLeetCodeCache = useLeetCodeStore((state) => state.clearCache);
  const clearCodeChefCache = useCodeChefStore((state) => state.clearCache);

  // Editing state: `null` = list view, otherwise the platform being added/edited.
  const [editing, setEditing] = useState<PlatformId | null>(null);
  const [editId, setEditId] = useState<string | undefined>(undefined);
  const [username, setUsername] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const startAdd = () => {
    const linked = new Set(accounts.map((account) => account.platform));
    const next = PLATFORMS.find((platform) => !linked.has(platform));
    if (!next) {
      setFormError('All three platforms are already linked.');
      return;
    }
    setEditing(next);
    setEditId(undefined);
    setUsername('');
    setFieldError(null);
    setFormError(null);
  };

  const startEdit = (account: PlatformAccount) => {
    setEditing(account.platform);
    setEditId(account.id);
    setUsername(account.username);
    setFieldError(null);
    setFormError(null);
  };

  const cancelEdit = () => {
    setEditing(null);
    setEditId(undefined);
    setUsername('');
    setFieldError(null);
    setFormError(null);
  };

  const submit = async () => {
    if (!editing) {
      return;
    }
    const check = validateUsername(editing, username);
    if (!check.ok) {
      setFieldError(check.error);
      return;
    }
    const authUser = useAuthStore.getState().user;
    if (!authUser) {
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      await saveAccount(db, authUser.id, {
        ...(editId ? { id: editId } : {}),
        platform: editing,
        username: check.value,
      });
      cancelEdit();
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : 'Could not save the account.');
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async (account: PlatformAccount) => {
    const authUser = useAuthStore.getState().user;
    if (!authUser) {
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      await disconnectAccount(db, authUser.id, account.id);
      if (account.platform === 'codeforces') {
        await clearCodeforcesCache(db, authUser.id, account.username);
      } else if (account.platform === 'leetcode') {
        await clearLeetCodeCache(db, authUser.id, account.username);
      } else if (account.platform === 'codechef') {
        await clearCodeChefCache(db, authUser.id, account.username);
      }
      setConfirmDelete(null);
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : 'Could not disconnect the account.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScreenContainer
      eyebrow="Accounts"
      title="Linked accounts"
      subtitle={fromCache ? 'Offline — showing saved data' : 'Your coding platforms'}
      trailing={
        <Pressable
          onPress={() => router.back()}
          accessibilityLabel="Close linked accounts"
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.closeButton,
            { backgroundColor: theme.backgroundElement, borderColor: theme.border },
            pressed && styles.pressed,
          ]}
        >
          <X size={16} color={theme.textSecondary} strokeWidth={1.75} />
        </Pressable>
      }
    >
      {unsyncedCount > 0 ? (
        <Notice tone="warning">
          <ThemedText variant="small" themeColor="warning">
            {unsyncedCount} change{unsyncedCount === 1 ? '' : 's'} waiting to sync
          </ThemedText>
        </Notice>
      ) : null}

      {editing ? (
        <View style={styles.section}>
          <SectionHeader
            title={editId ? 'Edit username' : `Link ${platformLabel(editing)}`}
            subtitle="Format-checked only — not verified against the platform"
          />
          <Card>
            <FormField
              label={usernameLabel(editing)}
              value={username}
              onChangeText={(value) => {
                setUsername(value);
                setFieldError(null);
              }}
              error={fieldError}
              autoCapitalize="none"
              autoFocus
              returnKeyType="done"
              onSubmitEditing={() => void submit()}
              placeholder={usernamePlaceholder(editing)}
            />
            {formError ? (
              <ThemedText variant="small" themeColor="danger" accessibilityRole="alert">
                {formError}
              </ThemedText>
            ) : null}
            <View style={styles.editorActions}>
              <PrimaryButton label="Save" onPress={() => void submit()} busy={busy} />
              <PrimaryButton label="Cancel" variant="ghost" onPress={cancelEdit} disabled={busy} />
            </View>
          </Card>
        </View>
      ) : (
        <PrimaryButton label="Link a platform" onPress={startAdd} />
      )}

      <View style={styles.section}>
        <SectionHeader title="Connected" subtitle="Status reflects server-side verification" />
        {status === 'loading' && accounts.length === 0 ? (
          <LoadingState label="Loading accounts…" />
        ) : status === 'error' && accounts.length === 0 ? (
          <ErrorState
            message={error ?? 'Your linked accounts could not be loaded.'}
            onRetry={() => {
              const authUser = useAuthStore.getState().user;
              if (authUser) {
                void load(db, authUser.id);
              }
            }}
          />
        ) : accounts.length === 0 ? (
          <ThemedText variant="small" themeColor="textMuted">
            Nothing linked yet. Add a platform to show it on your profile.
          </ThemedText>
        ) : (
          <Card padded={false}>
            {accounts.map((account, index) => {
              const statusMeta = STATUS_COPY[account.verificationStatus];
              const confirming = confirmDelete === account.id;
              const statusColor =
                statusMeta.tone === 'good'
                  ? theme.success
                  : statusMeta.tone === 'bad'
                    ? theme.danger
                    : theme.textMuted;
              return (
                <ListRow
                  key={account.id}
                  divider={index > 0}
                  leading={<PlatformBadge platform={account.platform} size="md" />}
                  title={
                    <ThemedText variant="heading" numberOfLines={1}>
                      @{account.username}
                    </ThemedText>
                  }
                  subtitle={
                    <View style={styles.statusRow}>
                      <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
                      <ThemedText variant="small" themeColor="textMuted">
                        {statusMeta.label}
                      </ThemedText>
                    </View>
                  }
                  trailing={
                    <View style={styles.accountActions}>
                      <IconButton
                        label={`Edit ${platformLabel(account.platform)} username`}
                        icon={<Pencil size={15} color={theme.textSecondary} strokeWidth={2.25} />}
                        onPress={() => startEdit(account)}
                        disabled={busy}
                      />
                      {confirming ? (
                        <>
                          <IconButton
                            label={`Confirm disconnect ${account.username}`}
                            icon={<Check size={15} color={theme.danger} strokeWidth={2.5} />}
                            onPress={() => void disconnect(account)}
                            disabled={busy}
                            danger
                          />
                          <IconButton
                            label="Cancel disconnect"
                            icon={<X size={15} color={theme.textSecondary} strokeWidth={2.5} />}
                            onPress={() => setConfirmDelete(null)}
                            disabled={busy}
                          />
                        </>
                      ) : (
                        <IconButton
                          label={`Disconnect ${account.username}`}
                          icon={<Trash2 size={15} color={theme.textSecondary} strokeWidth={2.25} />}
                          onPress={() => setConfirmDelete(account.id)}
                          disabled={busy}
                        />
                      )}
                    </View>
                  }
                />
              );
            })}
          </Card>
        )}
      </View>

      <View style={styles.footnote}>
        <Plug size={13} color={theme.textMuted} strokeWidth={2.25} />
        <ThemedText variant="small" themeColor="textMuted" style={styles.footnoteText}>
          Linking only stores your username. Verification and stats sync arrive in a later release.
        </ThemedText>
      </View>
    </ScreenContainer>
  );
}

/** Icon-only action button used in the account rows. */
function IconButton({
  label,
  icon,
  onPress,
  disabled,
  danger = false,
}: {
  label: string;
  icon: React.ReactNode;
  onPress: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  const theme = useTheme();

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      style={({ pressed }) => [
        styles.iconButton,
        {
          backgroundColor: danger ? withAlpha(theme.danger, 0.12) : theme.backgroundSelected,
          opacity: disabled ? 0.4 : 1,
        },
        pressed && styles.pressed,
      ]}
    >
      {icon}
    </Pressable>
  );
}

function platformLabel(platform: PlatformId): string {
  switch (platform) {
    case 'leetcode':
      return 'LeetCode';
    case 'codeforces':
      return 'Codeforces';
    default:
      return 'CodeChef';
  }
}

function usernameLabel(platform: PlatformId): string {
  return platform === 'codeforces' ? 'Codeforces handle' : `${platformLabel(platform)} username`;
}

function usernamePlaceholder(platform: PlatformId): string {
  switch (platform) {
    case 'leetcode':
      return 'e.g. neal_wu';
    case 'codeforces':
      return 'e.g. tourist';
    default:
      return 'e.g. joffan';
  }
}

const styles = StyleSheet.create({
  closeButton: {
    width: 34,
    height: 34,
    borderRadius: Radius.xs,
    borderWidth: Hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  section: {
    gap: Spacing.stack,
  },
  editorActions: {
    gap: Spacing.two,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  accountActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconButton: {
    width: 32,
    height: 32,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footnote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.two,
  },
  footnoteText: {
    flex: 1,
  },
  pressed: {
    opacity: 0.7,
  },
});
