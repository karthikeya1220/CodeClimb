import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import {
  CheckCircle2,
  ChevronLeft,
  Flag,
  NotebookPen,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Alert, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';

import { CircleButton } from '@/components/circle-button';
import { PressableScale } from '@/components/pressable-scale';
import { SegmentedControl } from '@/components/segmented-control';
import { Card } from '@/components/surface';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, withAlpha } from '@/constants/theme';
import { saveFocusSession, type FocusOutcome } from '@/db/focus';
import { addUpsolveItem } from '@/db/upsolve';
import { useTheme } from '@/hooks/use-theme';
import { useAuthStore } from '@/store/auth';
import { useReviewStore } from '@/store/review';
import type { Difficulty } from '@/types';
import { hapticImpact, hapticSuccess, hapticTick } from '@/utils/haptics';

const DURATION_OPTIONS = [
  { value: '25', label: '25m' },
  { value: '45', label: '45m' },
  { value: '90', label: '90m' },
] as const;

const PHASES = [
  { key: 'read', label: 'Read', share: 0.15, hint: 'Clarify constraints & examples' },
  { key: 'approach', label: 'Approach', share: 0.25, hint: 'Spot the pattern & complexity' },
  { key: 'code', label: 'Code', share: 0.45, hint: 'Write clean, minimal code' },
  { key: 'edge', label: 'Edge Cases', share: 0.15, hint: 'Dry-run empty, max & boundary inputs' },
] as const;

interface AttemptLap {
  atSeconds: number;
  label: string;
}

const RING_SIZE = 236;
const RING_STROKE = 11;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRC = 2 * Math.PI * RING_RADIUS;

export default function FocusModeScreen() {
  const params = useLocalSearchParams<{ title?: string; difficulty?: string; minutes?: string }>();
  const db = useSQLiteContext();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const userId = useAuthStore((s) => s.user?.id ?? 'guest');

  const initialMinutes = params.minutes === '45' || params.minutes === '90' ? params.minutes : '25';
  const [title, setTitle] = useState(params.title ? String(params.title) : '');
  const [difficulty] = useState<Difficulty>(
    params.difficulty === 'easy' || params.difficulty === 'hard' ? params.difficulty : 'medium',
  );
  const [durationKey, setDurationKey] = useState<'25' | '45' | '90'>(initialMinutes);
  const totalSeconds = Number(durationKey) * 60;

  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const [laps, setLaps] = useState<AttemptLap[]>([]);
  const [savedOutcome, setSavedOutcome] = useState<FocusOutcome | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const completedRef = useRef(false);
  // Wall-clock anchor: elapsed is derived from Date.now() so backgrounding
  // the app (which throttles setInterval) no longer undercounts the session.
  const anchorRef = useRef(0);
  const elapsedRef = useRef(0);

  useEffect(() => {
    elapsedRef.current = elapsed;
  }, [elapsed]);

  useEffect(() => {
    if (!running) return;
    anchorRef.current = Date.now() - elapsedRef.current * 1000;
    const id = setInterval(() => {
      const next = Math.min(totalSeconds, Math.floor((Date.now() - anchorRef.current) / 1000));
      if (next >= totalSeconds) {
        setElapsed(totalSeconds);
        setRunning(false);
        if (!completedRef.current) {
          completedRef.current = true;
          hapticSuccess();
        }
      } else {
        setElapsed(next);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [running, totalSeconds]);

  const progress = Math.min(1, elapsed / Math.max(1, totalSeconds));
  const remaining = Math.max(0, totalSeconds - elapsed);
  const mins = String(Math.floor(remaining / 60)).padStart(2, '0');
  const secs = String(remaining % 60).padStart(2, '0');

  const currentPhase = useMemo(() => {
    let cursor = 0;
    for (const p of PHASES) {
      cursor += p.share;
      if (progress <= cursor) return p;
    }
    return PHASES[PHASES.length - 1];
  }, [progress]);

  const handleToggleRun = () => {
    hapticImpact();
    setSavedOutcome(null);
    setRunning((prev) => !prev);
  };

  const handleExit = () => {
    if (elapsed > 0 && !savedOutcome) {
      Alert.alert(
        'Leave without saving?',
        'Your session log will be lost.',
        [
          { text: 'Keep focusing', style: 'cancel' },
          { text: 'Leave', style: 'destructive', onPress: () => router.back() },
        ],
        { cancelable: true },
      );
      return;
    }
    router.back();
  };

  const handleReset = () => {
    hapticTick();
    setRunning(false);
    setElapsed(0);
    setLaps([]);
    setSavedOutcome(null);
    setSaveError(null);
    completedRef.current = false;
  };

  const handleLogLap = (label: string) => {
    hapticTick();
    setLaps((prev) => [{ atSeconds: elapsed, label }, ...prev].slice(0, 8));
  };

  const handleFinish = async (outcome: FocusOutcome) => {
    setRunning(false);
    hapticSuccess();
    const cleanTitle = title.trim() || 'Focus session';
    try {
      await saveFocusSession(db, userId, {
        title: cleanTitle,
        targetMinutes: Number(durationKey),
        elapsedSeconds: elapsed,
        attempts: laps.length,
        outcome,
        laps: [...laps].reverse(),
      });
      if (outcome === 'upsolve') {
        await addUpsolveItem(db, userId, {
          title: cleanTitle,
          difficulty,
          note: `Logged from Focus Mode (${laps.length} lap${laps.length === 1 ? '' : 's'})`,
          dueInDays: 1,
        });
        await useReviewStore.getState().load(db, userId);
      }
      setSavedOutcome(outcome);
      setSaveError(null);
    } catch {
      setSaveError('Could not save this session. Please try again.');
    }
  };

  const dashOffset = RING_CIRC * (1 - progress);
  const phaseAccent =
    currentPhase.key === 'read'
      ? theme.accentBlue
      : currentPhase.key === 'approach'
        ? theme.warning
        : currentPhase.key === 'code'
          ? theme.success
          : theme.strong;

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: Math.max(insets.top, 16) + 8,
            paddingBottom: Math.max(insets.bottom, 20) + 24,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <CircleButton onPress={handleExit} accessibilityLabel="Exit Focus Mode">
            <ChevronLeft size={20} color={theme.strong} strokeWidth={1.8} />
          </CircleButton>
          <ThemedText variant="section">Focus Mode</ThemedText>
          <CircleButton onPress={handleReset} accessibilityLabel="Reset timer">
            <RotateCcw size={18} color={theme.strong} strokeWidth={1.8} />
          </CircleButton>
        </View>

        {/* Session title input */}
        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder="Problem title (e.g. LRU Cache)"
          placeholderTextColor={theme.textMuted}
          style={[
            styles.titleInput,
            { backgroundColor: theme.backgroundElement, color: theme.text },
          ]}
          accessibilityLabel="Focus session problem title"
        />

        {title.trim().length > 0 ? (
          <Pressable
            onPress={() => router.push({ pathname: '/problem', params: { title: title.trim() } })}
            accessibilityRole="button"
            accessibilityLabel="Open notes and attempt history for this problem"
            style={({ pressed }) => [
              styles.notesLink,
              { backgroundColor: theme.backgroundElement },
              pressed && styles.pressed,
            ]}
          >
            <NotebookPen size={15} color={theme.strong} strokeWidth={1.8} />
            <ThemedText variant="smallBold">Notes & attempt history</ThemedText>
          </Pressable>
        ) : null}

        {/* Duration switcher */}
        <SegmentedControl
          options={DURATION_OPTIONS}
          value={durationKey}
          onChange={(next) => {
            if (running) setRunning(false);
            setDurationKey(next);
            setElapsed(0);
            setSavedOutcome(null);
            completedRef.current = false;
          }}
          accessibilityLabel="Focus session duration"
        />

        {/* Sculpted circular SVG timer */}
        <View style={styles.timerWrap}>
          <Svg width={RING_SIZE} height={RING_SIZE}>
            <Circle
              cx={RING_SIZE / 2}
              cy={RING_SIZE / 2}
              r={RING_RADIUS}
              stroke={theme.track}
              strokeWidth={RING_STROKE}
              fill="none"
            />
            <Circle
              cx={RING_SIZE / 2}
              cy={RING_SIZE / 2}
              r={RING_RADIUS}
              stroke={phaseAccent}
              strokeWidth={RING_STROKE}
              strokeLinecap="round"
              strokeDasharray={`${RING_CIRC} ${RING_CIRC}`}
              strokeDashoffset={dashOffset}
              fill="none"
              transform={`rotate(-90 ${RING_SIZE / 2} ${RING_SIZE / 2})`}
            />
          </Svg>

          <View style={styles.timerCenter}>
            <ThemedText variant="eyebrow" style={{ color: phaseAccent }}>
              {currentPhase.label.toUpperCase()}
            </ThemedText>
            <ThemedText style={[styles.clock, { color: theme.text }]}>
              {mins}:{secs}
            </ThemedText>
            <ThemedText variant="small" themeColor="textSecondary" style={styles.phaseHint}>
              {currentPhase.hint}
            </ThemedText>
          </View>
        </View>

        {/* Phase progress bar */}
        <View style={styles.phaseRow}>
          {PHASES.map((phase) => {
            const active = phase.key === currentPhase.key;
            return (
              <View
                key={phase.key}
                style={[
                  styles.phaseChip,
                  {
                    backgroundColor: active ? withAlpha(phaseAccent, 0.14) : theme.track,
                    flex: phase.share,
                  },
                ]}
              >
                <ThemedText
                  variant="eyebrow"
                  numberOfLines={1}
                  style={{ color: active ? phaseAccent : theme.muted, fontSize: 10 }}
                >
                  {phase.label}
                </ThemedText>
              </View>
            );
          })}
        </View>

        {/* Primary play/pause + attempt lap buttons */}
        <View style={styles.controlRow}>
          <PressableScale
            onPress={handleToggleRun}
            style={[styles.primaryBtn, { backgroundColor: theme.primaryBg }]}
            containerStyle={styles.flex1}
            accessibilityRole="button"
            accessibilityLabel={running ? 'Pause session' : 'Start session'}
          >
            {running ? (
              <Pause size={18} color={theme.primaryText} strokeWidth={2} />
            ) : (
              <Play size={18} color={theme.primaryText} strokeWidth={2} />
            )}
            <ThemedText variant="smallBold" style={{ color: theme.primaryText }}>
              {running ? 'Pause' : elapsed > 0 ? 'Resume' : 'Start Focus'}
            </ThemedText>
          </PressableScale>

          <PressableScale
            onPress={() => handleLogLap('Attempt')}
            style={[styles.secondaryBtn, { backgroundColor: theme.backgroundElement }]}
            accessibilityRole="button"
            accessibilityLabel="Log attempt lap"
          >
            <Flag size={16} color={theme.strong} strokeWidth={1.8} />
            <ThemedText variant="smallBold">Lap ({laps.length})</ThemedText>
          </PressableScale>
        </View>

        {/* Lap log */}
        {laps.length > 0 ? (
          <Card style={styles.lapsCard}>
            <View style={styles.lapQuickRow}>
              <ThemedText variant="smallBold">Attempt log</ThemedText>
              <View style={styles.lapChips}>
                {(['Hint', 'WA', 'TLE'] as const).map((tag) => (
                  <Pressable
                    key={tag}
                    onPress={() => handleLogLap(tag)}
                    style={[styles.miniTag, { backgroundColor: theme.track }]}
                  >
                    <ThemedText variant="eyebrow" themeColor="strong">
                      +{tag}
                    </ThemedText>
                  </Pressable>
                ))}
              </View>
            </View>
            {laps.map((lap, idx) => (
              <View
                key={`${lap.atSeconds}-${idx}`}
                style={[
                  styles.lapRow,
                  idx > 0 && { borderTopWidth: 1, borderTopColor: theme.track },
                ]}
              >
                <ThemedText variant="small">{lap.label}</ThemedText>
                <ThemedText variant="small" themeColor="textMuted" style={styles.tabular}>
                  {String(Math.floor(lap.atSeconds / 60)).padStart(2, '0')}:
                  {String(lap.atSeconds % 60).padStart(2, '0')}
                </ThemedText>
              </View>
            ))}
          </Card>
        ) : null}

        {/* Save outcome actions */}
        <Card style={styles.finishCard}>
          <ThemedText variant="smallBold">Finish & save session</ThemedText>
          {saveError ? (
            <ThemedText variant="small" style={{ color: theme.danger ?? theme.warning }}>
              {saveError}
            </ThemedText>
          ) : null}
          {savedOutcome ? (
            <View style={styles.savedRow}>
              <CheckCircle2 size={16} color={theme.success} />
              <ThemedText variant="small" style={{ color: theme.success }}>
                {savedOutcome === 'upsolve'
                  ? 'Saved & queued for SM-2 upsolve tomorrow.'
                  : savedOutcome === 'solved'
                    ? 'Saved as solved — nice work!'
                    : 'Session saved locally.'}
              </ThemedText>
            </View>
          ) : (
            <View style={styles.outcomeRow}>
              <PressableScale
                onPress={() => void handleFinish('solved')}
                containerStyle={styles.flex1}
                style={[styles.outcomeBtn, { backgroundColor: withAlpha(theme.success, 0.14) }]}
              >
                <ThemedText variant="smallBold" style={{ color: theme.success }}>
                  Solved
                </ThemedText>
              </PressableScale>
              <PressableScale
                onPress={() => void handleFinish('upsolve')}
                containerStyle={styles.flex1}
                style={[styles.outcomeBtn, { backgroundColor: withAlpha(theme.warning, 0.14) }]}
              >
                <ThemedText variant="smallBold" style={{ color: theme.warning }}>
                  +Upsolve
                </ThemedText>
              </PressableScale>
              <PressableScale
                onPress={() => void handleFinish('partial')}
                containerStyle={styles.flex1}
                style={[styles.outcomeBtn, { backgroundColor: theme.track }]}
              >
                <ThemedText variant="smallBold" themeColor="strong">
                  Save log
                </ThemedText>
              </PressableScale>
            </View>
          )}
        </Card>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: {
    paddingHorizontal: Spacing.gutter,
    gap: 16,
    maxWidth: 540,
    width: '100%',
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  titleInput: {
    borderRadius: Radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14.5,
  },
  timerWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 6,
  },
  timerCenter: {
    position: 'absolute',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 28,
  },
  clock: {
    fontSize: 48,
    lineHeight: 54,
    fontWeight: '600',
    letterSpacing: -1.5,
    fontVariant: ['tabular-nums'],
  },
  phaseHint: {
    textAlign: 'center',
    fontSize: 12,
    lineHeight: 16,
  },
  phaseRow: {
    flexDirection: 'row',
    gap: 6,
  },
  phaseChip: {
    borderRadius: Radius.pill,
    paddingVertical: 6,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlRow: {
    flexDirection: 'row',
    gap: 10,
  },
  flex1: { flex: 1 },
  primaryBtn: {
    height: 48,
    borderRadius: Radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  secondaryBtn: {
    height: 48,
    paddingHorizontal: 18,
    borderRadius: Radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  notesLink: {
    height: 42,
    borderRadius: Radius.md,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pressed: {
    opacity: 0.65,
  },
  lapsCard: {
    gap: 8,
  },
  lapQuickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  lapChips: {
    flexDirection: 'row',
    gap: 6,
  },
  miniTag: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radius.pill,
  },
  lapRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  tabular: {
    fontVariant: ['tabular-nums'],
  },
  finishCard: {
    gap: 10,
  },
  outcomeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  outcomeBtn: {
    height: 40,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  savedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});
