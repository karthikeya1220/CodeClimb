import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Check, Pencil, Trash2, X } from 'lucide-react-native';

import { FormField, PrimaryButton } from '@/components/form-fields';
import { PlatformBadge } from '@/components/platform-badge';
import { ScreenContainer } from '@/components/screen-container';
import { SectionHeader } from '@/components/section-header';
import { ErrorState, LoadingState } from '@/components/states';
import { Card } from '@/components/surface';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, withAlpha } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { validateUsername } from '@/lib/validation';
import { useAuthStore } from '@/store/auth';
import { useDataStore } from '@/store/data';
import { useLeetCodeStore } from '@/store/leetcode';
import type { PlatformAccount, VerificationStatus } from '@/types';

const STATUS_COPY: Record<VerificationStatus, { label: string; tone: 'muted' | 'good' | 'bad' }> = {
  unverified: { label: 'Ownership unverified', tone: 'muted' },
  verified: { label: 'Verified', tone: 'good' },
  sync_error: { label: 'Sync issue', tone: 'bad' },
};

export default function AccountsScreen() {
  const db = useSQLiteContext();
  const theme = useTheme();
  const accounts = useDataStore((state) => state.accounts);
  const lcAccount = accounts.find((account) => account.platform === 'leetcode') ?? null;
  const status = useDataStore((state) => state.status);
  const fromCache = useDataStore((state) => state.fromCache);
  const unsyncedCount = useDataStore((state) => state.unsyncedCount);
  const error = useDataStore((state) => state.error);
  const load = useDataStore((state) => state.load);
  const saveAccount = useDataStore((state) => state.saveAccount);
  const disconnectAccount = useDataStore((state) => state.disconnectAccount);
  const clearLeetCodeCache = useLeetCodeStore((state) => state.clearCache);

  const [editing, setEditing] = useState(false);
  const [editId, setEditId] = useState<string | undefined>(undefined);
  const [username, setUsername] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const startAdd = () => {
    setEditing(true);
    setEditId(undefined);
    setUsername('');
    setFieldError(null);
    setFormError(null);
  };

  const startEdit = (account: PlatformAccount) => {
    setEditing(true);
    setEditId(account.id);
    setUsername(account.username);
    setFieldError(null);
    setFormError(null);
  };

  const cancelEdit = () => {
    setEditing(false);
    setEditId(undefined);
    setUsername('');
    setFieldError(null);
    setFormError(null);
  };

  const submit = async () => {
    const check = validateUsername('leetcode', username);
    if (!check.ok) {
      setFieldError(check.error);
      return;
    }
    const authUser = useAuthStore.getState().user;
    if (!authUser) return;

    setBusy(true);
    setFormError(null);
    try {
      await saveAccount(db, authUser.id, {
        ...(editId ? { id: editId } : {}),
        platform: 'leetcode',
        username: check.value,
      });
      cancelEdit();
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : 'Could not save the username.');
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async (account: PlatformAccount) => {
    const authUser = useAuthStore.getState().user;
    if (!authUser) return;

    setBusy(true);
    setFormError(null);
    try {
      await disconnectAccount(db, authUser.id, account.id);
      await clearLeetCodeCache(db, authUser.id, account.username);
      setConfirmDelete(false);
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : 'Could not disconnect the account.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScreenContainer
      title="LeetCode account"
      subtitle={fromCache ? 'Offline — showing saved link' : 'Manage your connected username'}
      trailing={
        <Pressable
          onPress={() => router.back()}
          accessibilityLabel="Close account settings"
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
        <View
          style={[
            styles.banner,
            { backgroundColor: withAlpha(theme.warning, 0.1), borderColor: theme.warning },
          ]}
        >
          <ThemedText variant="small" style={{ color: theme.warning }}>
            {unsyncedCount} change{unsyncedCount === 1 ? '' : 's'} waiting to sync
          </ThemedText>
        </View>
      ) : null}

      {editing ? (
        <Card style={styles.editor}>
          <SectionHeader
            title={editId ? 'Edit username' : 'Link LeetCode'}
            subtitle="Format-checked only — does not prove account ownership"
          />
          <FormField
            label="LeetCode username"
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
            placeholder="e.g. lee215"
          />
          {formError ? (
            <ThemedText variant="small" themeColor="danger" accessibilityRole="alert">
              {formError}
            </ThemedText>
          ) : null}
          <View style={styles.editorActions}>
            <PrimaryButton label="Save username" onPress={() => void submit()} busy={busy} />
            <PrimaryButton label="Cancel" variant="ghost" onPress={cancelEdit} disabled={busy} />
          </View>
        </Card>
      ) : !lcAccount ? (
        <PrimaryButton label="Link LeetCode username" onPress={startAdd} />
      ) : null}

      <View style={styles.section}>
        <SectionHeader title="Connection" />
        {status === 'loading' && !lcAccount ? (
          <LoadingState label="Loading account…" />
        ) : status === 'error' && !lcAccount ? (
          <ErrorState
            message={error ?? 'Your account could not be loaded.'}
            onRetry={() => {
              const authUser = useAuthStore.getState().user;
              if (authUser) void load(db, authUser.id);
            }}
          />
        ) : !lcAccount ? (
          <ThemedText variant="small" themeColor="textMuted">
            No LeetCode username linked yet.
          </ThemedText>
        ) : (
          <Card style={styles.accountRow}>
            <PlatformBadge platform="leetcode" size="sm" />
            <View style={styles.accountMeta}>
              <ThemedText variant="heading">@{lcAccount.username}</ThemedText>
              <View style={styles.statusRow}>
                <View
                  style={[
                    styles.statusDot,
                    {
                      backgroundColor:
                        STATUS_COPY[lcAccount.verificationStatus].tone === 'good'
                          ? theme.success
                          : STATUS_COPY[lcAccount.verificationStatus].tone === 'bad'
                            ? theme.danger
                            : theme.textMuted,
                    },
                  ]}
                />
                <ThemedText variant="small" themeColor="textMuted">
                  {STATUS_COPY[lcAccount.verificationStatus].label}
                </ThemedText>
              </View>
            </View>
            <View style={styles.accountActions}>
              <IconButton
                label="Edit LeetCode username"
                icon={<Pencil size={14} color={theme.textSecondary} strokeWidth={1.75} />}
                onPress={() => startEdit(lcAccount)}
                disabled={busy}
              />
              {confirmDelete ? (
                <View style={styles.confirmRow}>
                  <IconButton
                    label="Confirm disconnect"
                    icon={<Check size={14} color={theme.danger} strokeWidth={2} />}
                    onPress={() => void disconnect(lcAccount)}
                    disabled={busy}
                    danger
                  />
                  <IconButton
                    label="Cancel disconnect"
                    icon={<X size={14} color={theme.textSecondary} strokeWidth={2} />}
                    onPress={() => setConfirmDelete(false)}
                    disabled={busy}
                  />
                </View>
              ) : (
                <IconButton
                  label="Disconnect LeetCode account"
                  icon={<Trash2 size={14} color={theme.textSecondary} strokeWidth={1.75} />}
                  onPress={() => setConfirmDelete(true)}
                  disabled={busy}
                />
              )}
            </View>
          </Card>
        )}
      </View>

      <ThemedText variant="small" themeColor="textMuted">
        CodeClimb never asks for your LeetCode password, session cookie, or browser token. Usernames
        remain marked ownership-unverified until a verification challenge exists.
      </ThemedText>
    </ScreenContainer>
  );
}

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

const styles = StyleSheet.create({
  banner: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.sm,
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  closeButton: {
    width: 34,
    height: 34,
    borderRadius: Radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editor: {
    gap: 12,
  },
  editorActions: {
    gap: Spacing.two,
  },
  section: {
    gap: 10,
  },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  accountMeta: {
    flex: 1,
    gap: 2,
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
  confirmRow: {
    flexDirection: 'row',
    gap: 6,
  },
  iconButton: {
    width: 32,
    height: 32,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.72,
  },
});
