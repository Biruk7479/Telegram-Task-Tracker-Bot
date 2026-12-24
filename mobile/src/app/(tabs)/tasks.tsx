// Every task with its streak and graph, for you or the other person. Tap one
// for its numbers, or tick it right here; one-time tasks are listed below.
import { router } from 'expo-router';
import { memo, useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTick, type Place } from '../../components/celebrate';
import { Graph, GraphKey } from '../../components/graph';
import { usePull } from '../../components/pull';
import { Check, ItemSheet } from '../../components/today';
import { Card, Flame, Icon, IconButton, PressableScale, ScreenHeader, SectionTitle, Segmented, Stat, T } from '../../components/ui';
import { fetchTasks } from '../../lib/api';
import { shortDate } from '../../lib/dates';
import { scheduleText } from '../../lib/local';
import { useHabits, useRemote } from '../../lib/remote';
import { useStore } from '../../lib/store';
import { memberColor, type as size, usePalette } from '../../lib/theme';
import type { Habit, Occurrence, OverallPerson, Task } from '../../lib/types';

const PAGE = 14;
const CARD = 16;

function Overall({ person, color, today, width }: { person: OverallPerson; color: string; today: string; width: number }) {
  const p = usePalette();
  const [picked, setPicked] = useState<{ date: string; letter: string } | null>(null);
  const text: Record<string, string> = { 0: 'nothing done', 1: 'some done', 2: 'half done', 3: 'most done', 4: 'all done', W: 'not counted', '.': 'nothing due', '': 'before you started' };
  return (
    <Card style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row' }}>
        <Stat value={String(person.streak)} label="days in a row" />
        <Stat value={String(person.best)} label="best" />
        <Stat value={String(person.done)} label="tasks done" />
      </View>
      <Graph
        from={person.from} days={person.days} today={today} color={color} width={width} cell={13} gap={3} months
        selected={picked?.date} onPick={(date, letter) => setPicked(picked?.date === date ? null : { date, letter })}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 18 }}>
        <T size={12} color={picked ? p.text : p.muted} lines={1} style={{ flex: 1 }}>
          {picked ? `${shortDate(picked.date)}: ${text[picked.letter] ?? ''}` : 'Tap a day'}
        </T>
        <GraphKey color={color} overall />
      </View>
    </Card>
  );
}

const HabitCard = memo(function HabitCard({ habit, userId, color, today, width, schedule, item, onTick, onMore }: {
  habit: Habit; userId: string; color: string; today: string; width: number; schedule: string;
  /** Today's row, when it is due today. */
  item?: Occurrence; onTick?: (o: Occurrence, from: Place | null) => void; onMore?: (o: Occurrence) => void;
}) {
  const person = habit.people[userId];
  const open = () => router.push({ pathname: '/habit/[key]', params: { key: habit.key } });
  const done = !!item && item.status === 'done';
  const check = useRef<Place>(null);
  return (
    <PressableScale onPress={open} containerStyle={{ marginBottom: 10 }}>
      <Card plain style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
            <T bold lines={1}>{habit.name}</T>
            <T size={size.xs} muted lines={1}>{schedule}</T>
          </View>
          <Flame days={person.streak} />
          {item ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${done ? 'Undo' : 'Tick'} ${habit.name}`}
              hitSlop={10}
              disabled={!onTick}
              onPress={() => onTick?.(item, check.current)}
              onLongPress={() => onMore?.(item)}
            >
              <Check ref={check} o={item} color={color} diameter={36} />
            </Pressable>
          ) : null}
        </View>
        <Graph from={person.from} days={person.days} today={today} color={color} width={width} />
      </Card>
    </PressableScale>
  );
});

export default function TasksScreen() {
  const p = usePalette();
  const { width: screen } = useWindowDimensions();
  const { session, board, me } = useStore();
  const tickNow = useTick();
  const pull = usePull();
  const { report, failed } = useHabits();
  const { data: tasks } = useRemote<Task[]>('tasks', fetchTasks);
  const meId = session?.user.telegramId ?? '';
  const [who, setWho] = useState(meId);
  const [sheet, setSheet] = useState<Occurrence | null>(null);
  const width = screen - 2 * PAGE - 2 * CARD - 2;

  const index = Math.max(0, board?.members.findIndex((m) => m.userId === who) ?? 0);
  const color = memberColor(p, index);
  const mine = who === meId;

  const schedules = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of tasks ?? []) map.set(t._id, scheduleText(t));
    return map;
  }, [tasks]);
  const items = useMemo(() => {
    const map = new Map<string, Occurrence>();
    for (const o of board?.members[index]?.items ?? []) map.set(o.taskId, o);
    return map;
  }, [board, index]);

  // Due today first, then the rest, each by time.
  const habits = useMemo(() => {
    const list = (report?.habits ?? []).filter((h) => h.people[who]);
    const due = (h: Habit) => h.taskIds.some((id) => items.has(id));
    return [...list.filter(due), ...list.filter((h) => !due(h))];
  }, [report, who, items]);

  const once = useMemo(
    () => (tasks ?? []).filter((t) => t.type === 'one-time' && t.assignedTo.includes(who) && String(t.schedule?.date ?? '').slice(0, 10) >= (board?.today ?? '')),
    [tasks, who, board?.today],
  );

  const tick = useCallback((o: Occurrence, from: Place | null) => {
    if (o.status === 'missed' || o.status === 'ignored' || o.status === 'excused') setSheet(o);
    else tickNow(o, undefined, 1, from);
  }, [tickNow]);

  const overall = report?.members.find((m) => m.userId === who);
  const active = habits.filter((h) => h.people[who].streak > 0).length;

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: 'transparent' }}>
      <FlatList
        data={habits}
        keyExtractor={(h) => h.key}
        contentContainerStyle={{ padding: PAGE, paddingBottom: 28 }}
        showsVerticalScrollIndicator={false}
        initialNumToRender={4}
        maxToRenderPerBatch={4}
        windowSize={7}
        refreshControl={pull}
        ListHeaderComponent={(
          <View style={{ gap: 12, marginBottom: 10 }}>
            <ScreenHeader title="Tasks">
              <IconButton name="add" label="New task" filled onPress={() => router.push('/task/new')} />
            </ScreenHeader>
            {board ? (
              <Segmented
                value={who}
                onChange={setWho}
                options={[...board.members].sort((a) => (a.userId === meId ? -1 : 1)).map((m) => ({
                  value: m.userId,
                  label: m.userId === meId ? 'You' : m.name,
                  color: memberColor(p, board.members.indexOf(m)),
                }))}
              />
            ) : null}
            {overall && report ? <Overall key={who} person={overall} color={color} today={report.today} width={width} /> : null}
            {habits.length ? <SectionTitle right={active ? `${active} on a streak` : undefined}>Repeating</SectionTitle> : null}
          </View>
        )}
        renderItem={({ item: h }) => {
          const item = h.taskIds.map((id) => items.get(id)).find(Boolean);
          const own = h.taskIds.map((id) => schedules.get(id)).filter(Boolean);
          return (
            <HabitCard
              habit={h}
              userId={who}
              color={color}
              today={report!.today}
              width={width}
              schedule={own[0] ?? ([h.area, h.time].filter(Boolean).join(' · ') || 'Whenever')}
              item={item}
              onTick={mine ? tick : undefined}
              onMore={mine ? setSheet : undefined}
            />
          );
        }}
        ListEmptyComponent={report
          ? <T muted style={styles.empty}>No repeating tasks yet. Tap + to add one.</T>
          : failed ? <T muted style={styles.empty}>Could not load the tasks. Pull down to try again.</T>
            : <ActivityIndicator style={{ marginTop: 40 }} color={p.muted} />}
        ListFooterComponent={once.length ? (
          <View style={{ gap: 8, marginTop: 4 }}>
            <SectionTitle>One time</SectionTitle>
            {once.map((t) => (
              <Pressable
                key={t._id}
                onPress={() => router.push({ pathname: '/task/[id]', params: { id: t._id } })}
                style={({ pressed }) => (pressed ? { opacity: 0.6 } : null)}
              >
                <Card plain style={styles.once}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T bold lines={1}>{t.name}</T>
                    <T size={size.xs} muted lines={1}>
                      {[shortDate(String(t.schedule.date).slice(0, 10)), t.schedule.time, t.area].filter(Boolean).join(' · ')}
                    </T>
                  </View>
                  <Icon name="chevron-forward" size={18} />
                </Card>
              </Pressable>
            ))}
          </View>
        ) : undefined}
      />
      <ItemSheet
        item={sheet}
        excusesLeft={me?.excusesLeft ?? 0}
        onClose={() => setSheet(null)}
        onAction={(action, amount) => sheet && tickNow(sheet, action, amount)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  empty: { textAlign: 'center', marginTop: 40 },
  once: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 13 },
});
