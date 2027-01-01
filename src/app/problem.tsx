import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { ChevronLeft, NotebookPen, Play } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { CircleButton } from '@/components/circle-button';
import { PrimaryButton } from '@/components/form-fields';
import { ScreenContainer } from '@/components/screen-container';
import { SectionHeader } from '@/components/section-header';
import { EmptyState, Notice } from '@/components/states';
import { Card } from '@/components/surface';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, withAlpha } from '@/constants/theme';
import { loadFocusAttemptsByTitle, type FocusSessionRecord } from '@/db/focus';
import { loadProblemNote, saveProblemNote } from '@/db/notes';
import { useTheme } from '@/hooks/use-theme';
import { useAuthStore } from '@/store/auth';
import { hapticSuccess, hapticTick } from '@/utils/haptics';

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatElapsed(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const OUTCOME_LABEL: Record<string, string> = {
  solved: 'Solved',
  partial: 'Partial',
  upsolve: 'Upsolve',
};

export default function ProblemWorkspaceScreen() {
  const params = useLocalSearchParams<{ title?: string }>();
  const db = useSQLiteContext();
  const theme = useTheme();
  const authUser = useAuthStore((state) => state.user);
  const userId = authUser?.id ?? null;

  const [title, setTitle] = useState(params.title ? String(params.title) : '');
  const [note, setNote] = useState('');
  const [savedNote, setSavedNote] = useState('');
  const [noteUpdatedAt, setNoteUpdatedAt] = useState<string | null>(null);
  const [attempts, setAttempts] = useState<FocusSessionRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const cleanTitle = title.trim();

  const reload = useCallback(async () => {
    if (!userId || !cleanTitle) {
      setNote('');
      setSavedNote('');
      setNoteUpdatedAt(null);
      setAttempts([]);
      return;
    }
    setLoading(true);
    try {
      const [saved, history] = await Promise.all([
        loadProblemNote(db, userId, cleanTitle),
        loadFocusAttemptsByTitle(db, userId, cleanTitle),
      ]);
      setNote(saved?.note ?? '');
      setSavedNote(saved?.note ?? '');
      setNoteUpdatedAt(saved?.updatedAt ?? null);
      setAttempts(history);
    } catch {
      setNotice('Could not load this problem workspace.');
    } finally {
      setLoading(false);
    }
  }, [db, userId, cleanTitle]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const handleSaveNote = async () => {
    if (!userId || !cleanTitle) return;
    setSaving(true);
    setNotice(null);
    try {
      const result = await saveProblemNote(db, userId, cleanTitle, note);
      const saved = await loadProblemNote(db, userId, cleanTitle);
      // Mirror the persisted row exactly: the DB trims trailing whitespace and
      // deletes blank notes, so inventing `note`/`now` here would leave a
      // phantom "unsaved changes" state or a "Saved" stamp on a deleted note.
      const persisted = saved?.note ?? '';
      setNote(persisted);
      setSavedNote(persisted);
      setNoteUpdatedAt(result.updatedAt);
      hapticSuccess();
      setNotice(result.updatedAt ? 'Note saved on this device.' : 'Note cleared.');
    } catch {
      setNotice('Could not save the note. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const dirty = note !== savedNote;

  return (
    <ScreenContainer
      title="Problem workspace"
      subtitle={cleanTitle || 'Notes & attempt history'}
      trailing={
        <CircleButton
          size={38}
          onPress={() => router.back()}
          accessibilityLabel="Close problem workspace"
        >
          <ChevronLeft size={18} color={theme.strong} strokeWidth={1.8} />
        </CircleButton>
      }
    >
      {!params.title ? (
        <Card style={styles.card}>
          <ThemedText variant="smallBold">Problem title</ThemedText>
          <TextInput
            value={title}
            onChangeText={(value) => {
              setTitle(value);
              setNotice(null);
            }}
            placeholder="e.g. Two Sum"
            placeholderTextColor={theme.textMuted}
            style={[
              styles.titleInput,
              { backgroundColor: theme.backgroundElement, color: theme.text },
            ]}
            accessibilityLabel="Problem title"
          />
        </Card>
      ) : null}

      {notice ? (
        <Notice tone={notice.startsWith('Could not') ? 'error' : 'success'}>
          <ThemedText
            variant="small"
            style={{ color: notice.startsWith('Could not') ? theme.danger : theme.success }}
          >
            {notice}
          </ThemedText>
        </Notice>
      ) : null}

      {!cleanTitle ? (
        <EmptyState
          icon={NotebookPen}
          title="Start with a problem"
          description="Enter a problem title to write notes and see its attempt history."
        />
      ) : (
        <>
          <View style={styles.section}>
            <SectionHeader
              title="Notes"
              subtitle={
                noteUpdatedAt
                  ? `Saved ${formatDateTime(noteUpdatedAt)}`
                  : 'Private, stored only on this device'
              }
            />
            <Card style={styles.card}>
              <TextInput
                value={note}
                onChangeText={(value) => {
                  setNote(value);
                  setNotice(null);
                }}
                placeholder="Pattern, key insight, mistakes to remember…"
                placeholderTextColor={theme.textMuted}
                multiline
                textAlignVertical="top"
                style={[
                  styles.noteInput,
                  { backgroundColor: theme.backgroundElement, color: theme.text },
                ]}
                accessibilityLabel={`Notes for ${cleanTitle}`}
              />
              <PrimaryButton
                label={dirty ? 'Save note' : 'Saved'}
                onPress={() => void handleSaveNote()}
                busy={saving}
                disabled={!dirty}
              />
            </Card>
          </View>

          <View style={styles.section}>
            <SectionHeader
              title="Attempt timeline"
              subtitle={
                loading
                  ? 'Loading attempts…'
                  : `${attempts.length} focus session${attempts.length === 1 ? '' : 's'} logged`
              }
            />
            {attempts.length === 0 ? (
              <Card>
                <EmptyState
                  icon={Play}
                  title="No attempts yet"
                  description="Run a Focus Mode session with this title to log laps and outcomes here."
                />
              </Card>
            ) : (
              <Card padded={false}>
                {attempts.map((attempt, index) => (
                  <View
                    key={attempt.id}
                    style={[
                      styles.attemptRow,
                      index > 0 && { borderTopWidth: 1, borderTopColor: theme.track },
                    ]}
                  >
                    <View style={styles.attemptTop}>
                      <View
                        style={[
                          styles.outcomePill,
                          {
                            backgroundColor: withAlpha(
                              attempt.outcome === 'solved'
                                ? theme.success
                                : attempt.outcome === 'upsolve'
                                  ? theme.warning
                                  : theme.accentBlue,
                              0.14,
                            ),
                          },
                        ]}
                      >
                        <ThemedText
                          variant="eyebrow"
                          style={{
                            color:
                              attempt.outcome === 'solved'
                                ? theme.success
                                : attempt.outcome === 'upsolve'
                                  ? theme.warning
                                  : theme.accentBlue,
                          }}
                        >
                          {OUTCOME_LABEL[attempt.outcome] ?? attempt.outcome}
                        </ThemedText>
                      </View>
                      <ThemedText variant="small" themeColor="muted">
                        {formatDateTime(attempt.createdAt)}
                      </ThemedText>
                    </View>
                    <ThemedText variant="small" themeColor="textSecondary">
                      {formatElapsed(attempt.elapsedSeconds)} of {attempt.targetMinutes} min ·{' '}
                      {attempt.attempts} lap{attempt.attempts === 1 ? '' : 's'}
                    </ThemedText>
                    {attempt.laps.length > 0 ? (
                      <View style={styles.lapList}>
                        {attempt.laps.map((lap, lapIndex) => (
                          <View
                            key={`${attempt.id}-${lapIndex}`}
                            style={[styles.lapChip, { backgroundColor: theme.track }]}
                          >
                            <ThemedText variant="eyebrow" themeColor="strong">
                              {lap.label} · {formatElapsed(lap.atSeconds)}
                            </ThemedText>
                          </View>
                        ))}
                      </View>
                    ) : null}
                  </View>
                ))}
              </Card>
            )}
          </View>

          <Pressable
            onPress={() => {
              hapticTick();
              router.push({ pathname: '/focus', params: { title: cleanTitle } });
            }}
            accessibilityRole="button"
            accessibilityLabel={`Start a focus session for ${cleanTitle}`}
            style={({ pressed }) => [
              styles.focusBtn,
              { backgroundColor: theme.primaryBg },
              pressed && styles.pressed,
            ]}
          >
            <Play size={16} color={theme.primaryText} strokeWidth={2} />
            <ThemedText variant="smallBold" style={{ color: theme.primaryText }}>
              Start Focus session
            </ThemedText>
          </Pressable>
        </>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: 10,
  },
  card: {
    gap: 12,
  },
  titleInput: {
    borderRadius: Radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14.5,
  },
  noteInput: {
    borderRadius: Radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    lineHeight: 20,
    minHeight: 120,
  },
  attemptRow: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 6,
  },
  attemptTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  outcomePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.pill,
  },
  lapList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  lapChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.pill,
  },
  focusBtn: {
    height: 48,
    borderRadius: Radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: Spacing.two,
  },
  pressed: {
    opacity: 0.7,
  },
});
