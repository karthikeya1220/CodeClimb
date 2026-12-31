import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Check, Pencil, Trash2, X } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { CircleButton } from '@/components/circle-button';
import { FormField, PrimaryButton } from '@/components/form-fields';
import { PlatformBadge } from '@/components/platform-badge';
import { ScreenContainer } from '@/components/screen-container';
import { SectionHeader } from '@/components/section-header';
import { ErrorState, LoadingState, Notice } from '@/components/states';
import { Card } from '@/components/surface';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, withAlpha } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { validateUsername } from '@/lib/validation';
import { normalizeLeetCodeUsername } from '@/platforms/leetcode/normalize';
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

  const lcSnapshot = useLeetCodeStore((state) => state.snapshot);
  const clearLeetCodeCache = useLeetCodeStore((state) => state.clearCache);

  const [editing, setEditing] = useState(false);
  const [editId, setEditId] = useState<string | undefined>(undefined);
  const [username, setUsername] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const startAdd = () => {
    setEditing(true);
    setEditId(undefined);
    setUsername('');
    setFieldError(null);
    setFormError(null);
    setBannerMsg(null);
  };

  const startEdit = (account: PlatformAccount) => {
    setEditing(true);
    setEditId(account.id);
    setUsername(account.username);
    setFieldError(null);
    setFormError(null);
    setBannerMsg(null);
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
      setBannerMsg(`Saved @${check.value}. Return to Home or Profile to sync stats.`);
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
      setBannerMsg(`Disconnected @${account.username} and cleared local cached stats.`);
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : 'Could not disconnect the account.');
    } finally {
      setBusy(false);
    }
  };

  const hasPreview =
    lcAccount !== null &&
    lcSnapshot !== null &&
    lcSnapshot.usernameKey === normalizeLeetCodeUsername(lcAccount.username);

  return (
    <ScreenContainer
      title="LeetCode account"
      subtitle={fromCache ? 'Offline — showing saved link' : 'Manage your connected username'}
      trailing={
        <CircleButton
          size={38}
          onPress={() => router.back()}
          accessibilityLabel="Close account settings"
        >
          <X size={16} color={theme.strong} strokeWidth={1.75} />
        </CircleButton>
      }
    >
      {unsyncedCount > 0 ? (
        <Notice tone="warning">
          <ThemedText variant="small" themeColor="warning">
            {unsyncedCount} change{unsyncedCount === 1 ? '' : 's'} waiting to sync
          </ThemedText>
        </Notice>
      ) : null}

      {bannerMsg ? (
        <Notice tone="success">
          <ThemedText variant="small" style={{ color: theme.success }}>
            {bannerMsg}
          </ThemedText>
        </Notice>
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
          <ThemedText variant="small" themeColor="muted">
            No LeetCode username linked yet.
          </ThemedText>
        ) : (
          <>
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
                              : theme.muted,
                      },
                    ]}
                  />
                  <ThemedText variant="small" themeColor="muted">
                    {STATUS_COPY[lcAccount.verificationStatus].label}
                  </ThemedText>
                </View>
              </View>
              <View style={styles.accountActions}>
                <IconButton
                  label="Edit LeetCode username"
                  icon={<Pencil size={14} color={theme.strong} strokeWidth={1.75} />}
                  onPress={() => startEdit(lcAccount)}
                  disabled={busy}
                />
                {!confirmDelete ? (
                  <IconButton
                    label="Disconnect LeetCode account"
                    icon={<Trash2 size={14} color={theme.strong} strokeWidth={1.75} />}
                    onPress={() => setConfirmDelete(true)}
                    disabled={busy}
                  />
                ) : null}
              </View>
            </Card>

            {confirmDelete ? (
              <Notice tone="error">
                <ThemedText variant="small" themeColor="danger">
                  Disconnect @{lcAccount.username}? This clears the local LeetCode cache for this
                  handle on this device.
                </ThemedText>
                <View style={styles.confirmButtons}>
                  <Pressable
                    onPress={() => void disconnect(lcAccount)}
                    disabled={busy}
                    accessibilityRole="button"
                    style={({ pressed }) => [
                      styles.confirmBtn,
                      { backgroundColor: theme.danger },
                      pressed && styles.pressed,
                    ]}
                  >
                    <Check size={13} color="#FFFFFF" strokeWidth={2.5} />
                    <ThemedText variant="smallBold" style={{ color: '#FFFFFF' }}>
                      Disconnect
                    </ThemedText>
                  </Pressable>
                  <Pressable
                    onPress={() => setConfirmDelete(false)}
                    disabled={busy}
                    accessibilityRole="button"
                    style={({ pressed }) => [
                      styles.confirmBtn,
                      { backgroundColor: theme.track },
                      pressed && styles.pressed,
                    ]}
                  >
                    <ThemedText variant="smallBold" themeColor="textSecondary">
                      Cancel
                    </ThemedText>
                  </Pressable>
                </View>
              </Notice>
            ) : null}

            {hasPreview ? (
              <Card style={styles.previewCard}>
                <View style={styles.previewHeader}>
                  <ThemedText variant="heading">Handle found</ThemedText>
                  <ThemedText variant="eyebrow" themeColor="muted">
                    Ownership unverified
                  </ThemedText>
                </View>
                <ThemedText variant="small" themeColor="muted">
                  {lcSnapshot.solved.total} solved · E {lcSnapshot.solved.easy} · M{' '}
                  {lcSnapshot.solved.medium} · H {lcSnapshot.solved.hard}
                  {lcSnapshot.profileRanking !== null
                    ? ` · Rank #${lcSnapshot.profileRanking.toLocaleString()}`
                    : ''}
                </ThemedText>
              </Card>
            ) : null}
          </>
        )}
      </View>

      <ThemedText variant="small" themeColor="muted">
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
}: {
  label: string;
  icon: React.ReactNode;
  onPress: () => void;
  disabled?: boolean;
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
          backgroundColor: theme.track,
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
  confirmButtons: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  confirmBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: Radius.sm,
    paddingVertical: 7,
    paddingHorizontal: 12,
  },
  previewCard: {
    gap: 4,
    backgroundColor: withAlpha('#2EA15E', 0.06),
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  iconButton: {
    width: 34,
    height: 34,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.72,
  },
});
