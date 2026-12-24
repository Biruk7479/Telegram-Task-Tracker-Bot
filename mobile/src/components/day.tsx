// One day of the week strip or the calendar: its number, and a thin bar for
// each person showing how that day's tasks went.
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { dayNumber, longDate } from '../lib/dates';
import { memberColor, usePalette } from '../lib/theme';
import type { Member } from '../lib/types';
import { T } from './ui';

export interface DayCounts {
  done: number;
  failed: number;
  /** Still open today, or planned for a coming day. */
  open: number;
  waived: number;
}

/** null when nothing was due. */
export const countsOf = (m: { done: number; total: number; failed: number; waived?: number } | undefined): DayCounts | null => {
  if (!m?.total) return null;
  const waived = m.waived ?? 0;
  return { done: m.done, failed: m.failed, waived, open: Math.max(0, m.total - m.done - m.failed - waived) };
};

/** Today as the board shows it, so a tick counts before the server has it. */
export const countsNow = (m: Member | undefined) => countsOf(m && {
  done: m.done, total: m.items.filter((o) => o.status !== 'excused').length,
  failed: m.items.filter((o) => o.status === 'missed' || o.status === 'ignored').length,
});

export function DayBar({ counts, color, future, height = 5 }: { counts: DayCounts | null; color: string; future: boolean; height?: number }) {
  const p = usePalette();
  if (!counts) return <View style={{ height }} />;
  const pieces: [number, string, number][] = [
    [counts.done, color, 1],
    [counts.failed, p.danger, 0.5],
    [counts.open + counts.waived, future ? color : p.text, future ? 0.24 : 0.13],
  ];
  return (
    <View style={{ height, flexDirection: 'row', gap: 1.5, alignSelf: 'stretch' }}>
      {pieces.map(([n, c, opacity], i) => (n ? <View key={i} style={{ flex: n, borderRadius: height / 2, backgroundColor: c, opacity }} /> : null))}
    </View>
  );
}

export const DayCell = memo(function DayCell({ date, counts, today, selected, dim, onPress }: {
  date: string;
  /** Zen's, then Lily's. */
  counts: (DayCounts | null)[];
  today: string;
  selected?: boolean;
  /** A day of the month before or after. */
  dim?: boolean;
  onPress?: (date: string) => void;
}) {
  const p = usePalette();
  const isToday = date === today;
  const future = date > today;
  const perfect = !future && counts.some(Boolean) && counts.every((c) => !c || (c.done > 0 && !c.failed && !c.open && !c.waived));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${longDate(date)}${isToday ? ', today' : ''}`}
      accessibilityState={{ selected }}
      onPress={() => onPress?.(date)}
      style={({ pressed }) => [styles.cell, {
        backgroundColor: selected ? `${p.text}14` : perfect ? `${p.good}26` : 'transparent',
        borderColor: selected ? p.text : 'transparent',
        opacity: dim ? 0.38 : pressed ? 0.6 : 1,
      }]}
    >
      <View style={[styles.number, isToday ? { backgroundColor: p.accent } : null]}>
        <T size={14} bold={isToday || selected} color={isToday ? p.card : p.text} style={{ fontVariant: ['tabular-nums'] }}>{dayNumber(date)}</T>
      </View>
      <DayBar counts={counts[0] ?? null} color={memberColor(p, 0)} future={future} />
      <DayBar counts={counts[1] ?? null} color={memberColor(p, 1)} future={future} />
    </Pressable>
  );
});

const styles = StyleSheet.create({
  // flex: 1 in a row of seven: the columns always share the full width, on any
  // phone, so a weekday can never slip into the next row.
  cell: { flex: 1, minWidth: 0, borderRadius: 12, borderWidth: 1.5, paddingHorizontal: 4, paddingTop: 4, paddingBottom: 6, gap: 3, alignItems: 'center' },
  number: { minWidth: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
});
