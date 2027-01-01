import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import {
  CloudDownload,
  CloudUpload,
  Download,
  KeyRound,
  Mail,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Share, StyleSheet, View } from 'react-native';

import { CircleButton } from '@/components/circle-button';
import { FormField, PrimaryButton } from '@/components/form-fields';
import { ScreenContainer } from '@/components/screen-container';
import { SectionHeader } from '@/components/section-header';
import { Notice } from '@/components/states';
import { Card } from '@/components/surface';
import { ThemedText } from '@/components/themed-text';
import { backUpUserData, loadBackupMeta, restoreUserData } from '@/cloud/backup';
import { withAlpha } from '@/constants/theme';
import { deleteLocalUserData } from '@/db/account';
import { loadUserDataExport } from '@/db/export';
import { useTheme } from '@/hooks/use-theme';
import { validateEmail, validatePassword, validatePasswordConfirmation } from '@/lib/validation';
import { cancelSmartDailyReminder } from '@/platforms/contests/smart-reminders';
import { cancelDueReviewReminder } from '@/platforms/reviews/review-reminders';
import { unregisterBackgroundLeetCodeSync } from '@/background/leetcode-sync';
import { isSupabaseConfigured, getSupabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/auth';
import { useCatalogStore } from '@/store/catalog';
import { useReviewStore } from '@/store/review';
import { useSettingsStore } from '@/store/settings';
import { hapticSuccess, hapticTick, hapticWarning } from '@/utils/haptics';

/** Human-readable "last backup" copy; never throws on a bad timestamp. */
function formatBackupTime(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return 'an earlier time';
  return new Date(ms).toLocaleString();
}

export default function AccountScreen() {
  const db = useSQLiteContext();
  const theme = useTheme();

  const authUser = useAuthStore((state) => state.user);
  const busy = useAuthStore((state) => state.busy);
  const storeError = useAuthStore((state) => state.error);
  const clearError = useAuthStore((state) => state.clearError);
  const changePassword = useAuthStore((state) => state.changePassword);
  const changeEmail = useAuthStore((state) => state.changeEmail);
  const deleteUserAccount = useAuthStore((state) => state.deleteUserAccount);

  // Change email
  const [newEmail, setNewEmail] = useState('');
  const [emailPassword, setEmailPassword] = useState('');
  const [emailFieldError, setEmailFieldError] = useState<string | null>(null);
  const [emailNotice, setEmailNotice] = useState<string | null>(null);

  // Change password
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordFieldError, setPasswordFieldError] = useState<string | null>(null);
  const [passwordNotice, setPasswordNotice] = useState<string | null>(null);

  // Delete account
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteFieldError, setDeleteFieldError] = useState<string | null>(null);

  // Export
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  // Cloud backup
  const [cloudBusy, setCloudBusy] = useState<'backup' | 'restore' | null>(null);
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(null);
  const [cloudNotice, setCloudNotice] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);
  const loadReviews = useReviewStore((state) => state.load);
  const hydrateCatalog = useCatalogStore((state) => state.hydrate);
  const hydrateSettings = useSettingsStore((state) => state.hydrate);

  const resetNotices = () => {
    setEmailNotice(null);
    setPasswordNotice(null);
    setExportNotice(null);
    setEmailFieldError(null);
    setPasswordFieldError(null);
    setDeleteFieldError(null);
    clearError();
  };

  const submitEmail = async () => {
    resetNotices();
    if (!authUser) return;
    const emailCheck = validateEmail(newEmail);
    if (!emailCheck.ok) {
      setEmailFieldError(emailCheck.error);
      return;
    }
    if (emailCheck.value === authUser.email.toLowerCase()) {
      setEmailFieldError('Enter a different email address.');
      return;
    }
    if (!emailPassword) {
      setEmailFieldError('Enter your current password');
      return;
    }
    const ok = await changeEmail(emailPassword, emailCheck.value);
    if (ok) {
      hapticSuccess();
      setNewEmail('');
      setEmailPassword('');
      setEmailNotice(
        'Confirmation sent. Open the link in your inbox to finish changing your email.',
      );
    }
  };

  const submitPassword = async () => {
    resetNotices();
    if (!currentPassword) {
      setPasswordFieldError('Enter your current password.');
      return;
    }
    const nextCheck = validatePassword(newPassword);
    if (!nextCheck.ok) {
      setPasswordFieldError(nextCheck.error);
      return;
    }
    const confirmCheck = validatePasswordConfirmation(newPassword, confirmPassword);
    if (!confirmCheck.ok) {
      setPasswordFieldError(confirmCheck.error);
      return;
    }
    const ok = await changePassword(currentPassword, newPassword);
    if (ok) {
      hapticSuccess();
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordNotice('Password changed.');
    }
  };

  // Surface when the cloud copy was last written so the overwrite warning
  // (and the row subtitle) can name it. Best-effort: never blocks the screen.
  useEffect(() => {
    if (!authUser || !isSupabaseConfigured()) return;
    let cancelled = false;
    void loadBackupMeta(getSupabase(), authUser.id)
      .then((value) => {
        if (!cancelled) setLastBackupAt(value);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [authUser]);

  const submitDelete = async () => {
    resetNotices();
    if (!deletePassword) {
      setDeleteFieldError('Enter your password to confirm.');
      return;
    }
    const userId = authUser?.id ?? null;
    hapticWarning();
    const ok = await deleteUserAccount(deletePassword);
    if (!ok) return;
    // The server row and synced data are gone. Wipe local user data too, so
    // nothing remains on this device, and clear scheduled notifications.
    let wiped = true;
    if (userId) {
      wiped = await deleteLocalUserData(db, userId)
        .then(() => true)
        .catch(() => false);
    }
    await Promise.allSettled([
      cancelSmartDailyReminder(),
      cancelDueReviewReminder(),
      unregisterBackgroundLeetCodeSync(),
    ]);
    // Never strand the user on a screen for an account that no longer exists.
    router.replace('/welcome');
    if (!wiped) {
      Alert.alert(
        'Account deleted',
        'Your account was deleted, but some local data could not be cleared from this device.',
      );
    }
  };

  const runCloudBackup = async () => {
    if (!authUser) return;
    setCloudNotice(null);
    setCloudBusy('backup');
    try {
      const summary = await backUpUserData(db, authUser.id, getSupabase());
      hapticSuccess();
      setLastBackupAt(new Date().toISOString());
      setCloudNotice({
        tone: 'success',
        text: `Backed up ${summary.reviewItems} review items, ${summary.focusSessions} focus sessions, ${summary.checklistItems} tasks, ${summary.notes} notes, and ${summary.solved} solved problems.`,
      });
    } catch {
      setCloudNotice({
        tone: 'error',
        text: 'Could not back up. Check your connection and try again.',
      });
    } finally {
      setCloudBusy(null);
    }
  };

  const handleCloudBackup = () => {
    if (cloudBusy || !authUser) return;
    if (!isSupabaseConfigured()) {
      setCloudNotice({ tone: 'error', text: 'Cloud backup is not configured on this build.' });
      return;
    }
    if (lastBackupAt) {
      // Never silently destroy a possibly-newer backup written elsewhere.
      Alert.alert(
        'Replace cloud backup?',
        `Your existing backup from ${formatBackupTime(lastBackupAt)} will be replaced with this device's data.`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Back up', style: 'destructive', onPress: () => void runCloudBackup() },
        ],
        { cancelable: true },
      );
      return;
    }
    void runCloudBackup();
  };

  const runCloudRestore = async () => {
    if (!authUser) return;
    setCloudNotice(null);
    if (!isSupabaseConfigured()) {
      setCloudNotice({ tone: 'error', text: 'Cloud backup is not configured on this build.' });
      return;
    }
    setCloudBusy('restore');
    try {
      const summary = await restoreUserData(db, authUser.id, getSupabase());
      await Promise.all([
        loadReviews(db, authUser.id),
        hydrateCatalog(db, authUser.id),
        hydrateSettings(db),
      ]).catch(() => undefined);
      hapticSuccess();
      setCloudNotice({
        tone: 'success',
        text: `Restored ${summary.reviewItems} review items, ${summary.focusSessions} focus sessions, ${summary.checklistItems} tasks, ${summary.notes} notes, and ${summary.solved} solved problems.`,
      });
    } catch {
      setCloudNotice({
        tone: 'error',
        text: 'Could not restore from cloud. Check your connection and try again.',
      });
    } finally {
      setCloudBusy(null);
    }
  };

  const handleCloudRestore = () => {
    if (cloudBusy) return;
    Alert.alert(
      'Restore from cloud?',
      'This replaces review items, focus sessions, checklist, notes, and history on this device with the latest cloud backup. Local settings are merged by key.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Restore',
          style: 'destructive',
          onPress: () => void runCloudRestore(),
        },
      ],
      { cancelable: true },
    );
  };

  const handleExport = async () => {
    resetNotices();
    if (!authUser) return;
    try {
      const local = await loadUserDataExport(db, authUser.id);
      await Share.share({
        title: 'CodeClimb Data Export',
        message: JSON.stringify(
          { ...local, account: { id: authUser.id, email: authUser.email } },
          null,
          2,
        ),
      });
      hapticTick();
    } catch {
      setExportNotice('Could not open the share sheet. Try again.');
    }
  };

  return (
    <ScreenContainer
      title="Account & security"
      subtitle={authUser?.email ? `Signed in as ${authUser.email}` : 'Manage your sign-in details'}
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
      {storeError ? (
        <Notice tone="error" icon={ShieldAlert}>
          <ThemedText variant="small" themeColor="danger" accessibilityRole="alert">
            {storeError}
          </ThemedText>
        </Notice>
      ) : null}

      {/* ── Change email ─────────────────────────────────────────────── */}
      <View style={styles.section}>
        <SectionHeader
          title="Email address"
          subtitle="We send a confirmation link before the change takes effect"
        />
        <Card style={styles.formCard}>
          <View style={styles.formHeader}>
            <View style={[styles.iconWell, { backgroundColor: withAlpha(theme.accentBlue, 0.12) }]}>
              <Mail size={15} color={theme.accentBlue} strokeWidth={1.9} />
            </View>
            <ThemedText variant="heading">{authUser?.email ?? 'No email'}</ThemedText>
          </View>
          <FormField
            label="New email"
            value={newEmail}
            onChangeText={(value) => {
              setNewEmail(value);
              setEmailFieldError(null);
              clearError();
            }}
            error={emailFieldError}
            keyboardType="email-address"
            autoComplete="email"
            textContentType="emailAddress"
            placeholder="new@example.com"
          />
          <FormField
            label="Current password"
            value={emailPassword}
            onChangeText={(value) => {
              setEmailPassword(value);
              setEmailFieldError(null);
              clearError();
            }}
            secureTextEntry
            autoComplete="current-password"
            textContentType="password"
            placeholder="••••••••••••"
          />
          {emailNotice ? (
            <Notice tone="success">
              <ThemedText variant="small" style={{ color: theme.success }}>
                {emailNotice}
              </ThemedText>
            </Notice>
          ) : null}
          <PrimaryButton
            label="Change email"
            onPress={() => void submitEmail()}
            busy={busy}
            disabled={!newEmail || !emailPassword}
          />
        </Card>
      </View>

      {/* ── Change password ──────────────────────────────────────────── */}
      <View style={styles.section}>
        <SectionHeader title="Password" subtitle="At least 8 characters" />
        <Card style={styles.formCard}>
          <View style={styles.formHeader}>
            <View style={[styles.iconWell, { backgroundColor: theme.track }]}>
              <KeyRound size={15} color={theme.strong} strokeWidth={1.9} />
            </View>
            <ThemedText variant="heading">Change password</ThemedText>
          </View>
          <FormField
            label="Current password"
            value={currentPassword}
            onChangeText={(value) => {
              setCurrentPassword(value);
              setPasswordFieldError(null);
              clearError();
            }}
            secureTextEntry
            autoComplete="current-password"
            textContentType="password"
            placeholder="••••••••••••"
          />
          <FormField
            label="New password"
            value={newPassword}
            onChangeText={(value) => {
              setNewPassword(value);
              setPasswordFieldError(null);
              clearError();
            }}
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
            placeholder="At least 8 characters"
          />
          <FormField
            label="Confirm new password"
            value={confirmPassword}
            onChangeText={(value) => {
              setConfirmPassword(value);
              setPasswordFieldError(null);
              clearError();
            }}
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
            placeholder="Repeat new password"
          />
          {passwordFieldError ? (
            <ThemedText variant="small" themeColor="danger" accessibilityRole="alert">
              {passwordFieldError}
            </ThemedText>
          ) : null}
          {passwordNotice ? (
            <Notice tone="success">
              <ThemedText variant="small" style={{ color: theme.success }}>
                {passwordNotice}
              </ThemedText>
            </Notice>
          ) : null}
          <PrimaryButton
            label="Update password"
            onPress={() => void submitPassword()}
            busy={busy}
            disabled={!currentPassword || !newPassword || !confirmPassword}
          />
        </Card>
      </View>

      {/* ── Export data ──────────────────────────────────────────────── */}
      <View style={styles.section}>
        <SectionHeader
          title="Your data"
          subtitle="Download a JSON copy of synced and local-only data"
        />
        <Card padded={false}>
          <Pressable
            onPress={() => void handleExport()}
            accessibilityRole="button"
            accessibilityLabel="Export all your data as JSON"
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          >
            <View style={[styles.iconWell, { backgroundColor: theme.track }]}>
              <Download size={15} color={theme.strong} strokeWidth={1.9} />
            </View>
            <View style={styles.rowMeta}>
              <ThemedText variant="heading">Export my data</ThemedText>
              <ThemedText variant="small" themeColor="muted">
                Review queue, checklist, focus sessions, dismissals & history
              </ThemedText>
            </View>
          </Pressable>
          {exportNotice ? (
            <View style={styles.inlineNotice}>
              <Notice tone="error">
                <ThemedText variant="small" themeColor="danger">
                  {exportNotice}
                </ThemedText>
              </Notice>
            </View>
          ) : null}
        </Card>
      </View>

      {/* ── Cloud backup ─────────────────────────────────────────────── */}
      <View style={styles.section}>
        <SectionHeader
          title="Cloud backup"
          subtitle="Copy your review queue, notes, attempts, checklist, and history to your account"
        />
        <Card padded={false}>
          <Pressable
            onPress={() => void handleCloudBackup()}
            disabled={cloudBusy !== null}
            accessibilityRole="button"
            accessibilityLabel="Back up feature data to the cloud"
            style={({ pressed }) => [
              styles.row,
              pressed && styles.pressed,
              cloudBusy !== null && { opacity: 0.6 },
            ]}
          >
            <View style={[styles.iconWell, { backgroundColor: theme.track }]}>
              {cloudBusy === 'backup' ? (
                <ActivityIndicator size="small" color={theme.strong} />
              ) : (
                <CloudUpload size={15} color={theme.strong} strokeWidth={1.9} />
              )}
            </View>
            <View style={styles.rowMeta}>
              <ThemedText variant="heading">Back up to cloud</ThemedText>
              <ThemedText variant="small" themeColor="muted">
                {lastBackupAt
                  ? `Last backup ${formatBackupTime(lastBackupAt)} · only your account can read it`
                  : 'Encrypted in transit · only your account can read it'}
              </ThemedText>
            </View>
          </Pressable>
          <View style={{ height: 1, backgroundColor: theme.track }} />
          <Pressable
            onPress={handleCloudRestore}
            disabled={cloudBusy !== null}
            accessibilityRole="button"
            accessibilityLabel="Restore feature data from cloud backup"
            style={({ pressed }) => [
              styles.row,
              pressed && styles.pressed,
              cloudBusy !== null && { opacity: 0.6 },
            ]}
          >
            <View style={[styles.iconWell, { backgroundColor: theme.track }]}>
              {cloudBusy === 'restore' ? (
                <ActivityIndicator size="small" color={theme.strong} />
              ) : (
                <CloudDownload size={15} color={theme.strong} strokeWidth={1.9} />
              )}
            </View>
            <View style={styles.rowMeta}>
              <ThemedText variant="heading">Restore from cloud</ThemedText>
              <ThemedText variant="small" themeColor="muted">
                Replaces local feature data with your latest backup
              </ThemedText>
            </View>
          </Pressable>
          {cloudNotice ? (
            <View style={styles.inlineNotice}>
              <Notice tone={cloudNotice.tone}>
                <ThemedText
                  variant="small"
                  style={{
                    color: cloudNotice.tone === 'error' ? theme.danger : theme.success,
                  }}
                >
                  {cloudNotice.text}
                </ThemedText>
              </Notice>
            </View>
          ) : null}
        </Card>
      </View>

      {/* ── Delete account ───────────────────────────────────────────── */}
      <View style={styles.section}>
        <SectionHeader title="Danger zone" />
        {!confirmDelete ? (
          <Card padded={false}>
            <Pressable
              onPress={() => {
                hapticWarning();
                setConfirmDelete(true);
                clearError();
              }}
              accessibilityRole="button"
              accessibilityLabel="Delete account"
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            >
              <View style={[styles.iconWell, { backgroundColor: withAlpha(theme.danger, 0.12) }]}>
                <Trash2 size={15} color={theme.danger} strokeWidth={1.9} />
              </View>
              <View style={styles.rowMeta}>
                <ThemedText variant="heading" style={{ color: theme.danger }}>
                  Delete account
                </ThemedText>
                <ThemedText variant="small" themeColor="muted">
                  Permanently removes your account and all synced data
                </ThemedText>
              </View>
            </Pressable>
          </Card>
        ) : (
          <Card style={styles.formCard}>
            <Notice tone="error" icon={ShieldAlert}>
              <ThemedText variant="small" themeColor="danger">
                This permanently deletes your account, profile, linked LeetCode username, goals, and
                local data on this device. This cannot be undone.
              </ThemedText>
            </Notice>
            <FormField
              label="Password"
              value={deletePassword}
              onChangeText={(value) => {
                setDeletePassword(value);
                setDeleteFieldError(null);
                clearError();
              }}
              error={deleteFieldError}
              secureTextEntry
              autoComplete="current-password"
              textContentType="password"
              placeholder="Confirm with your password"
            />
            <View style={styles.formActions}>
              <PrimaryButton
                label="Delete account permanently"
                variant="danger"
                onPress={() => void submitDelete()}
                busy={busy}
                disabled={!deletePassword}
              />
              <PrimaryButton
                label="Cancel"
                variant="ghost"
                onPress={() => {
                  setConfirmDelete(false);
                  setDeletePassword('');
                  setDeleteFieldError(null);
                  clearError();
                }}
                disabled={busy}
              />
            </View>
          </Card>
        )}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: 10,
  },
  formCard: {
    gap: 12,
  },
  formHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  formActions: {
    gap: 8,
  },
  iconWell: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
  },
  rowMeta: {
    flex: 1,
    gap: 2,
  },
  inlineNotice: {
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  pressed: {
    opacity: 0.65,
  },
});
