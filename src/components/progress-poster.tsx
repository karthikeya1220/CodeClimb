import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import type { DailyActivityPoint } from '@/analytics/engine';
import { Fonts } from '@/constants/theme';

export type PosterTheme = 'dark' | 'ivory';

type ProgressPosterProps = {
  posterTheme: PosterTheme;
  displayName: string;
  username: string | null;
  totalSolved: number;
  easy: number;
  medium: number;
  hard: number;
  streakDays: number;
  rating: number | null;
  series: DailyActivityPoint[];
  ratingPoints: number[];
};

/**
 * Self-contained sculpted stat poster captured to PNG via `react-native-view-shot`
 * and shared natively via `expo-sharing`. Zero backend required.
 */
export function ProgressPoster({
  posterTheme,
  displayName,
  username,
  totalSolved,
  easy,
  medium,
  hard,
  streakDays,
  rating,
  series,
  ratingPoints,
}: ProgressPosterProps) {
  const isDark = posterTheme === 'dark';
  const bg = isDark ? '#0B0B0D' : '#F3F2EE';
  const card = isDark ? '#161619' : '#FFFFFF';
  const text = isDark ? '#F5F5F7' : '#181816';
  const muted = isDark ? '#8E8D94' : '#7A7872';
  const track = isDark ? '#26262A' : '#EAE8E2';
  const easyC = isDark ? '#55C17B' : '#2EA15E';
  const medC = isDark ? '#D98E4E' : '#D98245';
  const hardC = isDark ? '#A6A49C' : '#434340';
  const heat = isDark
    ? ['#1E2220', '#1E4C32', '#257647', '#36B064', '#68DF94']
    : ['#E8E9E4', '#BDE7C8', '#6BD08B', '#2AA65B', '#1D7D44'];

  const total = Math.max(1, easy + medium + hard);
  const sparkPath = buildSparkPath(ratingPoints, 256, 44);

  return (
    <View style={[styles.poster, { backgroundColor: bg }]}>
      <View style={styles.topRow}>
        <View style={styles.brandRow}>
          <Svg width={20} height={20} viewBox="0 0 28 28">
            <Path
              d="M9.5 3.5 C12.5 5.2, 15.5 5.2, 18.5 3.5 C21.8 1.6, 26.4 6.2, 24.5 9.5 C22.8 12.5, 22.8 15.5, 24.5 18.5 C26.4 21.8, 21.8 26.4, 18.5 24.5 C15.5 22.8, 12.5 22.8, 9.5 24.5 C6.2 26.4, 1.6 21.8, 3.5 18.5 C5.2 15.5, 5.2 12.5, 3.5 9.5 C1.6 6.2, 6.2 1.6, 9.5 3.5 Z"
              fill={text}
            />
            <Path d="M14 9.5 L18.5 14 L14 18.5 L9.5 14 Z" fill={bg} />
          </Svg>
          <Text style={[styles.brandText, { color: text }]}>CodeClimb</Text>
        </View>
        {username ? <Text style={[styles.handle, { color: muted }]}>@{username}</Text> : null}
      </View>

      <View style={styles.identity}>
        <Text style={[styles.name, { color: text }]} numberOfLines={1}>
          {displayName}
        </Text>
        <Text style={[styles.sub, { color: muted }]}>LeetCode Progress Snapshot</Text>
      </View>

      <View style={[styles.kpiGrid, { backgroundColor: card }]}>
        <View style={styles.kpiCell}>
          <Text style={[styles.kpiVal, { color: text }]}>{totalSolved}</Text>
          <Text style={[styles.kpiLbl, { color: muted }]}>Solved</Text>
        </View>
        <View style={[styles.kpiDiv, { backgroundColor: track }]} />
        <View style={styles.kpiCell}>
          <Text style={[styles.kpiVal, { color: text }]}>{streakDays}d</Text>
          <Text style={[styles.kpiLbl, { color: muted }]}>Streak</Text>
        </View>
        <View style={[styles.kpiDiv, { backgroundColor: track }]} />
        <View style={styles.kpiCell}>
          <Text style={[styles.kpiVal, { color: text }]}>{rating ?? '—'}</Text>
          <Text style={[styles.kpiLbl, { color: muted }]}>Rating</Text>
        </View>
      </View>

      {/* Difficulty ratio bar */}
      <View style={[styles.sectionCard, { backgroundColor: card }]}>
        <View style={styles.barTrack}>
          <View
            style={[styles.barSeg, { flex: Math.max(0.05, easy / total), backgroundColor: easyC }]}
          />
          <View
            style={[styles.barSeg, { flex: Math.max(0.05, medium / total), backgroundColor: medC }]}
          />
          <View
            style={[styles.barSeg, { flex: Math.max(0.05, hard / total), backgroundColor: hardC }]}
          />
        </View>
        <View style={styles.diffLegend}>
          <Text style={[styles.diffText, { color: easyC }]}>Easy {easy}</Text>
          <Text style={[styles.diffText, { color: medC }]}>Med {medium}</Text>
          <Text style={[styles.diffText, { color: hardC }]}>Hard {hard}</Text>
        </View>
      </View>

      {/* Mini heatmap */}
      <View style={[styles.sectionCard, { backgroundColor: card }]}>
        <Text style={[styles.miniTitle, { color: muted }]}>Recent Activity</Text>
        <View style={styles.heatRow}>
          {series.slice(-14).map((p) => {
            const idx = p.uniqueSolved <= 0 ? 0 : Math.min(4, p.uniqueSolved);
            return (
              <View key={p.dateKey} style={[styles.heatCell, { backgroundColor: heat[idx] }]} />
            );
          })}
        </View>
      </View>

      {sparkPath ? (
        <View style={[styles.sectionCard, { backgroundColor: card }]}>
          <Text style={[styles.miniTitle, { color: muted }]}>Contest Rating Trend</Text>
          <Svg width="100%" height={44} viewBox="0 0 256 44">
            <Path
              d={sparkPath}
              stroke={isDark ? '#4F7CFF' : '#3F6DF6'}
              strokeWidth={2.5}
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        </View>
      ) : null}

      <Text style={[styles.footer, { color: muted }]}>
        Tracked locally · github.com/karthikeya1220/CodeClimb
      </Text>
    </View>
  );
}

function buildSparkPath(values: number[], width: number, height: number): string | null {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = Math.max(10, max - min);
  const pad = 4;
  return values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * width;
      const y = pad + (1 - (v - min) / range) * (height - pad * 2);
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

const styles = StyleSheet.create({
  poster: {
    width: 300,
    padding: 20,
    borderRadius: 22,
    gap: 14,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  brandText: {
    fontFamily: Fonts.semiBold,
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.3,
  },
  handle: {
    fontFamily: Fonts.medium,
    fontSize: 12,
  },
  identity: {
    gap: 2,
  },
  name: {
    fontFamily: Fonts.semiBold,
    fontSize: 22,
    fontWeight: '600',
    letterSpacing: -0.6,
  },
  sub: {
    fontFamily: Fonts.regular,
    fontSize: 12,
  },
  kpiGrid: {
    flexDirection: 'row',
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  kpiCell: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  kpiDiv: {
    width: 1,
    height: 28,
  },
  kpiVal: {
    fontFamily: Fonts.semiBold,
    fontSize: 20,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.5,
  },
  kpiLbl: {
    fontFamily: Fonts.regular,
    fontSize: 11,
  },
  sectionCard: {
    borderRadius: 14,
    padding: 12,
    gap: 8,
  },
  barTrack: {
    flexDirection: 'row',
    height: 8,
    borderRadius: 99,
    overflow: 'hidden',
    gap: 3,
  },
  barSeg: {
    borderRadius: 99,
  },
  diffLegend: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  diffText: {
    fontFamily: Fonts.medium,
    fontSize: 11.5,
    fontVariant: ['tabular-nums'],
  },
  miniTitle: {
    fontFamily: Fonts.medium,
    fontSize: 11,
  },
  heatRow: {
    flexDirection: 'row',
    gap: 4,
    justifyContent: 'space-between',
  },
  heatCell: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: 3.5,
  },
  footer: {
    fontFamily: Fonts.regular,
    fontSize: 10.5,
    textAlign: 'center',
    letterSpacing: 0.2,
  },
});
