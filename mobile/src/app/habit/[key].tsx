// One task's page: its graph, streaks, how often it gets done and on which
// weekdays, for each person who has it. Also where it is edited, and where it
// gets its own small home-screen widget.
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTick, type Place } from '../../components/celebrate';
import { Graph, GraphKey } from '../../components/graph';
import { usePull } from '../../components/pull';
import { Check, ItemSheet } from '../../components/today';
import { Avatar, Button, Card, Flame, IconButton, PressableScale, ScreenHeader, Stat, T } from '../../components/ui';
import { fetchTasks } from '../../lib/api';
import { addDays, shortDate, WEEK_LETTERS, WEEKDAYS } from '../../lib/dates';
import { countsOf, LETTER_TEXT } from '../../lib/habits';
import { scheduleText } from '../../lib/local';
import { useHabits, useRemote } from '../../lib/remote';
import { useStore } from '../../lib/store';
import { memberColor, type as size, usePalette } from '../../lib/theme';
import type { HabitPerson, Occurrence, Task } from '../../lib/types';
import { canPinHabit, pinHabit } from '../../widgets/native';

const PAGE = 14;
const CARD = 16;

// How often it gets done on each weekday, Monday first.
function Weekdays({ person, color }: { person: HabitPerson; color: string }) {
  const p = usePalette();
  const days = countsOf(person.from, person.days).weekdays;
  const rate = (d: { done: number; due: number }) => (d.due ? d.done / d.due : 0);
  const best = days.reduce((b, d, i) => (d.due >= 2 && rate(d) > rate(days[b]) ? i : b), 0);
  const name = WEEKDAYS[(best + 1) % 7];
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {days.map((d, i) => (
          <View key={i} style={{ flex: 1, alignItems: 'center', gap: 4 }} accessibilityLabel={`${WEEKDAYS[(i + 1) % 7]}: ${d.done} of ${d.due}`}>
            <T size={11} muted lines={1}>{d.due ? `${d.done}/${d.due}` : ' '}</T>
            <View style={{ height: 52, alignSelf: 'stretch', justifyContent: 'flex-end' }}>
              <View style={[StyleSheet.absoluteFill, { borderRadius: 7, backgroundColor: p.text, opacity: d.due ? 0.08 : 0.03 }]} />
              {d.done ? <View style={{ height: `${Math.max(10, 100 * rate(d))}%`, borderRadius: 7, backgroundColor: color }} /> : null}
            </View>
            <T size={12} muted>{WEEK_LETTERS[i]}</T>
          </View>
        ))}
      </View>
      {rate(days[best]) > 0 && person.due >= 5 ? <T size={size.xs} muted>Best on {name}s</T> : null}
    </View>
  );
}

function PersonCard({ person, name, mine, index, today, width }: { person: HabitPerson; name: string; mine: boolean; index: number; today: string; width: number }) {
  const p = usePalette();
  const color = memberColor(p, index);
  const [picked, setPicked] = useState<{ date: string; letter: string } | null>(null);
  return (
    <Card style={{ gap: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Avatar name={name} color={color} diameter={26} />
        <T bold lines={1} style={{ flex: 1 }}>{mine ? 'You' : name}</T>
        <Flame days={person.streak} big />
      </View>
      <View style={{ flexDirection: 'row' }}>
        <Stat value={String(person.streak)} label="in a row" />
        <Stat value={String(person.best)} label="best" />
        <Stat value={String(person.done)} label={person.done === 1 ? 'time done' : 'times done'} />
        <Stat value={person.rate === null ? '–' : `${person.rate}%`} label="of the time" />
      </View>
      <View style={{ gap: 10 }}>
        <Graph
          from={person.from} days={person.days} today={today} color={color} width={width} cell={13} gap={3} months
          selected={picked?.date} onPick={(date, letter) => setPicked(picked?.date === date ? null : { date, letter })}
        />
        <T size={size.xs} muted={!picked}>{picked ? `${shortDate(picked.date)}: ${LETTER_TEXT[picked.letter] ?? ''}` : 'Tap a day to see what happened'}</T>
        <GraphKey color={color} />
      </View>
      <Weekdays person={person} color={color} />
    </Card>
  );
}

export default function HabitScreen() {
  const p = usePalette();
  const { width: screen } = useWindowDimensions();
  const { key } = useLocalSearchParams<{ key: string }>();
  const { session, board, me } = useStore();
  const tickNow = useTick();
  const pull = usePull();
  const check = useRef<Place>(null);
  const { report, failed } = useHabits();
  const { data: tasks } = useRemote<Task[]>('tasks', fetchTasks);
  const [sheet, setSheet] = useState<Occurrence | null>(null);
  const [note, setNote] = useState('');
  const habit = report?.habits.find((h) => h.key === key);
  const meId = session?.user.telegramId ?? '';
  const back = <IconButton name="chevron-back" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />;

  if (!habit || !report || !board) {
    return (
      <SafeAreaView style={{ flex: 1, padding: PAGE }}>
        <ScreenHeader title="" left={back} />
        {report || failed
          ? <T muted style={{ textAlign: 'center', marginTop: 40 }}>{report ? 'This task has no streak any more.' : 'Could not load this task.'}</T>
          : <ActivityIndicator style={{ marginTop: 40 }} color={p.muted} />}
      </SafeAreaView>
    );
  }

  const own = (tasks ?? []).filter((t) => habit.taskIds.includes(t._id));
  const item = me?.items.find((o) => habit.taskIds.includes(o.taskId));
  const mine = habit.people[meId];
  const people = Object.keys(habit.people).sort((a) => (a === meId ? -1 : 1));
  const indexOf = (userId: string) => board.members.findIndex((m) => m.userId === userId);
  const width = screen - 2 * PAGE - 2 * CARD - 2;
  const tick = (o: Occurrence) => (o.status === 'missed' || o.status === 'ignored' || o.status === 'excused' ? setSheet(o) : tickNow(o, undefined, 1, check.current));
  const nextDate = mine?.next;

  const pin = async () => {
    const ok = await pinHabit(habit.taskId, habit.name);
    setNote(ok
      ? 'Check your home screen to place it.'
      : 'Your launcher can’t add it from here. Hold an empty spot on the home screen, choose Widgets, then Lizen, then One task.');
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: 'transparent' }}>
      <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false} refreshControl={pull}>
        <ScreenHeader over={habit.area || undefined} title={habit.name} lines={2} left={back}>
          <IconButton name="create-outline" label="Edit task" onPress={() => router.push({ pathname: '/task/[id]', params: { id: habit.taskId } })} />
        </ScreenHeader>

        {own.length ? <T size={size.sm} muted style={{ paddingHorizontal: 4 }}>{own.map((t) => scheduleText(t)).join('\n')}</T> : null}

        {mine ? (
          <PressableScale onPress={item ? () => tick(item) : undefined} onLongPress={item ? () => setSheet(item) : undefined} disabled={!item}>
            <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              {item ? <Check ref={check} o={item} color={memberColor(p, indexOf(meId))} diameter={38} /> : null}
              <View style={{ flex: 1 }}>
                <T bold>{!item ? 'Not due today' : item.status === 'done' ? 'Done today' : item.target > 1 ? `${item.progress} of ${item.target} ${item.unit}`.trim() : 'Tick it for today'}</T>
                <T size={size.xs} muted>
                  {item ? (item.status === 'done' ? 'Tap to undo' : 'Hold for No, Excuse or Undo')
                    : nextDate ? `Next: ${nextDate === addDays(report.today, 1) ? 'tomorrow' : shortDate(nextDate)}` : 'No next day planned'}
                </T>
              </View>
            </Card>
          </PressableScale>
        ) : null}

        {people.map((userId) => (
          <PersonCard
            key={userId}
            person={habit.people[userId]}
            name={board.members[indexOf(userId)]?.name ?? ''}
            mine={userId === meId}
            index={indexOf(userId)}
            today={report.today}
            width={width}
          />
        ))}

        {mine && canPinHabit ? (
          <Card style={{ gap: 10 }}>
            <T bold>Put it on your home screen</T>
            <T size={size.sm} muted>A one-square widget with the streak on it. One tap ticks it.</T>
            <Button label="Add the widget" onPress={pin} />
            {note ? <T size={size.sm} muted>{note}</T> : null}
          </Card>
        ) : null}
      </ScrollView>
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
  page: { padding: PAGE, gap: 12, paddingBottom: 28 },
});
