// A month at a glance: every day has a bar for each person (done, missed,
// still to come), and the chosen day lists its tasks below. Weeks run Monday
// to Sunday and always show all seven days.
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { countsNow, countsOf, DayCell } from '../../components/day';
import { Check } from '../../components/today';
import { usePull } from '../../components/pull';
import { Avatar, Card, IconButton, ScreenHeader, SectionTitle, T } from '../../components/ui';
import { fetchHistory } from '../../lib/api';
import { addMonths, longDate, monthTitle, monthWeeks, WEEK_LETTERS } from '../../lib/dates';
import { habitKey } from '../../lib/habits';
import { useHabits, useRemote } from '../../lib/remote';
import { useStore } from '../../lib/store';
import { memberColor, type as size, usePalette } from '../../lib/theme';
import type { HistoryItem, HistoryMember, Member } from '../../lib/types';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

const statusText = (i: HistoryItem) => {
  if (i.waived && i.status !== 'done') return 'Not counted';
  switch (i.status) {
    case 'done': return 'Done';
    case 'missed': return i.progress > 0 ? `${i.progress} of ${i.target}` : 'Said no';
    case 'ignored': return i.progress > 0 ? `${i.progress} of ${i.target}` : 'Missed';
    case 'excused': return 'Excused';
    case 'planned': return 'Planned';
    default: return i.progress > 0 ? `${i.progress} of ${i.target}` : 'Still open';
  }
};

// Today comes from the board, which already has the ticks not sent yet.
const fromBoard = (m: Member): HistoryMember => ({
  state: 'open',
  done: m.done,
  total: m.items.filter((o) => o.status !== 'excused').length,
  failed: 0, pending: 0, waived: 0, penalty: 0,
  items: m.items.map((o) => ({
    taskId: o.taskId, name: o.taskName, time: o.time, area: o.area, status: o.status, progress: o.progress, target: o.target, unit: o.unit,
  })),
});

function summary(day: HistoryMember, future: boolean) {
  if (!day.items.length) return 'Nothing due';
  if (future) return plural(day.items.length, 'task');
  const parts = [`${day.done} of ${day.total} done`];
  if (day.waived) parts.push(`${day.waived} not counted`);
  if (day.penalty) parts.push(`−${day.penalty} pts`);
  return parts.join(' · ');
}

function DayList({ name, index, day, future, hasStreak }: {
  name: string; index: number; day: HistoryMember; future: boolean; hasStreak: (key: string) => boolean;
}) {
  const p = usePalette();
  const color = memberColor(p, index);
  return (
    <View style={{ gap: 10 }}>
      <View style={styles.row}>
        <Avatar name={name} color={color} diameter={26} />
        <T bold lines={1} style={{ flexShrink: 1 }}>{name}</T>
        <T size={size.sm} muted lines={1} style={{ flex: 1, textAlign: 'right' }}>{summary(day, future)}</T>
      </View>
      {day.items.map((i) => {
        const key = habitKey(i.name);
        const quiet = i.status === 'planned' || (i.waived && i.status !== 'done');
        return (
          <Pressable
            key={i.taskId}
            disabled={!hasStreak(key)}
            onPress={() => router.push({ pathname: '/habit/[key]', params: { key } })}
            style={({ pressed }) => [styles.row, { gap: 10, opacity: pressed ? 0.6 : 1 }]}
          >
            <Check o={{ ...i, status: i.status === 'planned' || quiet ? 'pending' : i.status }} color={color} diameter={24} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T size={size.sm} lines={2}>{i.name}</T>
              {i.time || i.area ? <T size={12} muted lines={1}>{[i.time, i.area].filter(Boolean).join(' · ')}</T> : null}
            </View>
            <T
              size={size.xs}
              bold={i.status === 'done' || i.status === 'missed' || i.status === 'ignored'}
              color={quiet ? p.muted : i.status === 'missed' || i.status === 'ignored' ? p.danger : i.status === 'done' ? p.text : p.muted}
            >
              {statusText(i)}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function CalendarScreen() {
  const p = usePalette();
  const { session, board } = useStore();
  const pull = usePull();
  const { date: asked, at } = useLocalSearchParams<{ date?: string; at?: string }>();
  const { width } = useWindowDimensions();
  const today = board?.today ?? '';
  const [chosen, setChosen] = useState<{ month: string; date: string } | null>(null);
  // Until you pick something it follows today, also when a new day starts.
  const month = chosen?.month ?? today.slice(0, 7);
  const selected = chosen?.date ?? today;

  // Coming from the week strip on the Today screen; `at` tells two visits apart.
  const [seen, setSeen] = useState<string | undefined>();
  if (asked && at !== seen) {
    setSeen(at);
    setChosen({ month: asked.slice(0, 7), date: asked });
  }

  const weeks = useMemo(() => (month ? monthWeeks(month) : []), [month]);
  const from = weeks[0]?.[0] ?? '';
  const to = weeks.at(-1)?.[6] ?? '';
  const { data, loading, failed } = useRemote(
    month ? `month.${month}` : null,
    useCallback((s) => fetchHistory(s, from, to), [from, to]),
  );

  const { report } = useHabits();
  const habitKeys = useMemo(() => new Set(report?.habits.map((h) => h.key)), [report]);
  const hasStreak = useCallback((key: string) => habitKeys.has(key), [habitKeys]);

  const days = useMemo(() => new Map(data?.days.map((d) => [d.date, d.members])), [data]);
  const members = useMemo(() => board?.members ?? [], [board]);
  const pick = useCallback((date: string) => setChosen({ month: date.slice(0, 7), date }), []);

  if (!board || !session) return <SafeAreaView style={{ flex: 1 }} />;

  const go = (n: number) => {
    const next = addMonths(month, n);
    setChosen({ month: next, date: next === today.slice(0, 7) ? today : `${next}-01` });
  };
  const dayOf = (m: Member) => (selected === today ? fromBoard(m) : days.get(selected)?.[m.userId]);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: 'transparent' }}>
      <ScrollView
        contentContainerStyle={styles.page}
        showsVerticalScrollIndicator={false}
        refreshControl={pull}
      >
        <ScreenHeader title={monthTitle(month, width < 350)}>
          <IconButton name="chevron-back" label="Previous month" onPress={() => go(-1)} />
          <IconButton name="chevron-forward" label="Next month" onPress={() => go(1)} />
        </ScreenHeader>

        <Card style={styles.month}>
          <View style={styles.week}>
            {WEEK_LETTERS.map((d, i) => (
              <T key={i} size={size.xs} bold muted style={{ flex: 1, textAlign: 'center' }}>{d}</T>
            ))}
          </View>
          {weeks.map((week) => (
            <View key={week[0]} style={styles.week}>
              {week.map((date) => (
                <DayCell
                  key={date}
                  date={date}
                  today={today}
                  counts={members.map((m) => (date === today ? countsNow(m) : countsOf(days.get(date)?.[m.userId])))}
                  selected={date === selected}
                  dim={date.slice(0, 7) !== month}
                  onPress={pick}
                />
              ))}
            </View>
          ))}
          <View style={styles.key}>
            {members.map((m, i) => (
              <View key={m.userId} style={styles.keyItem}>
                <View style={[styles.keyBar, { backgroundColor: memberColor(p, i) }]} />
                <T size={12} muted>{m.name}</T>
              </View>
            ))}
            <View style={styles.keyItem}><View style={[styles.keyBar, { backgroundColor: p.danger, opacity: 0.5 }]} /><T size={12} muted>missed</T></View>
            <View style={styles.keyItem}><View style={[styles.keyBar, { backgroundColor: p.text, opacity: 0.13 }]} /><T size={12} muted>open or not counted</T></View>
          </View>
        </Card>

        <SectionTitle
          right={selected === today && month === today.slice(0, 7) ? 'Today' : (
            <Pressable accessibilityRole="button" hitSlop={10} onPress={() => setChosen(null)}><T size={size.sm} bold>Back to today</T></Pressable>
          )}
        >{longDate(selected)}</SectionTitle>
        <Card style={{ gap: 14 }}>
          {members.map((m, i) => {
            const day = dayOf(m);
            return day ? (
              <View key={m.userId} style={i ? [styles.divided, { borderTopColor: p.track }] : null}>
                <DayList name={m.name} index={i} day={day} future={selected > today} hasStreak={hasStreak} />
              </View>
            ) : null;
          })}
          {selected !== today && !days.has(selected) ? (
            loading ? <ActivityIndicator color={p.muted} style={{ paddingVertical: 12 }} />
              : <T size={size.sm} muted>{failed ? 'Could not load this day. Pull down to try again.' : 'Nothing here.'}</T>
          ) : null}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 14, gap: 12, paddingBottom: 28 },
  month: { paddingHorizontal: 8, paddingVertical: 12, gap: 3 },
  week: { flexDirection: 'row', gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  divided: { borderTopWidth: 1, paddingTop: 14 },
  key: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 4, paddingHorizontal: 8, paddingTop: 8 },
  keyItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  keyBar: { width: 14, height: 5, borderRadius: 3 },
});
