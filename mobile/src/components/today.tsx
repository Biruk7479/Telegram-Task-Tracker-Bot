// Pieces of the Today screen: the duel, your list, the other person's list,
// the week, the savings goal, and the sheet that opens on a long press.
import { useEffect, useRef, useState, type Ref } from 'react';
import { Animated, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { WEEK_LETTERS } from '../lib/dates';
import { counterText, shortNumber } from '../lib/local';
import { memberColor, type as size, usePalette } from '../lib/theme';
import type { Action, Board, Goal, Member, Occurrence } from '../lib/types';
import type { Place } from './celebrate';
import { countsNow, countsOf, DayCell } from './day';
import { DuoRing } from './ring';
import { Avatar, Bar, Button, Card, Flame, Icon, PressableScale, Stat, T } from './ui';

function Side({ member, index }: { member: Member | undefined; index: number }) {
  const p = usePalette();
  if (!member) return <View style={{ flex: 1 }} />;
  return (
    <View style={styles.side}>
      <Avatar name={member.name} color={memberColor(p, index)} diameter={30} />
      <T size={size.sm} bold lines={1}>{member.name}</T>
      <T size={size.xl} bold lines={1} style={styles.numbers}>{member.weeklyXp}</T>
      <T size={12} muted>points</T>
    </View>
  );
}

// Both of you around the ring: Lily on the left, Zen on the right, as in the logo.
export function DuelCard({ board, me }: { board: Board; me: Member | null }) {
  const p = usePalette();
  const [zen, lily] = board.members;
  const owed = board.members.flatMap((m) => m.pendingRewards.map((r) => ({ name: m.name, r })));
  return (
    <Card style={{ gap: 14 }}>
      <View style={styles.duel}>
        <Side member={lily} index={1} />
        <DuoRing members={board.members} />
        <Side member={zen} index={0} />
      </View>
      <View style={[styles.stats, { borderTopColor: p.track }]}>
        <Stat value={String(board.sharedStreak)} label={board.sharedStreak === 1 ? 'day together' : 'days together'} />
        <View style={[styles.rule, { backgroundColor: p.track }]} />
        <Stat value={me?.score?.atStake ? `−${me.score.atStake}` : '0'} label="at stake today" color={me?.score?.atStake ? p.danger : p.good} />
        <View style={[styles.rule, { backgroundColor: p.track }]} />
        <Stat value={String(board.daysLeftInWeek)} label={board.daysLeftInWeek === 1 ? 'day left' : 'days left'} />
      </View>
      {owed.length ? (
        <View style={[styles.row, { alignItems: 'flex-start' }]}>
          <Icon name="alert-circle" size={18} color={p.danger} />
          <T size={size.sm} style={{ flex: 1 }}><T size={size.sm} bold>{owed[0].name} owes a dare: </T>{owed[0].r}</T>
        </View>
      ) : null}
    </Card>
  );
}

// The checkbox pops when an item becomes done.
export function Check({ o, color, diameter = 32, ref }: { o: Pick<Occurrence, 'status' | 'target' | 'progress'>; color: string; diameter?: number; ref?: Ref<Place> }) {
  const p = usePalette();
  const done = o.status === 'done';
  const failed = o.status === 'missed' || o.status === 'ignored';
  const scale = useState(() => new Animated.Value(1))[0];
  const wasDone = useRef(done);
  useEffect(() => {
    if (done && !wasDone.current) {
      scale.setValue(0.35);
      Animated.spring(scale, { toValue: 1, useNativeDriver: true, friction: 3, tension: 130 }).start();
    }
    wasDone.current = done;
  }, [done, scale]);

  const partial = !done && o.target > 1 && o.progress > 0;
  return (
    <Animated.View
      ref={ref}
      style={{
        width: diameter, height: diameter, borderRadius: diameter * 0.34, borderWidth: 2, alignItems: 'center', justifyContent: 'center',
        transform: [{ scale }, { rotate: scale.interpolate({ inputRange: [0.35, 1], outputRange: ['-35deg', '0deg'] }) }],
        borderColor: done || partial ? color : failed ? p.danger : `${p.text}38`,
        backgroundColor: done ? color : failed ? `${p.danger}1F` : partial ? `${color}24` : 'transparent',
      }}
    >
      {done ? <Icon name="checkmark" size={diameter * 0.66} color="#fff" />
        : failed ? <Icon name="close" size={diameter * 0.6} color={p.danger} />
          : o.status === 'excused' ? <Icon name="remove" size={diameter * 0.6} />
            : partial ? <T size={size.sm} bold color={p.text}>{o.progress}</T> : null}
    </Animated.View>
  );
}

const metaOf = (o: Occurrence) => [counterText(o) && `${counterText(o)} ${o.unit}`.trim(), o.time, o.area].filter(Boolean).join(' · ');

// One of your tasks. The row lights up for a moment when it gets done.
function TaskRow({ o, color, late, streak, onTap, onMore }: {
  o: Occurrence; color: string; late: boolean; streak: number | null;
  onTap: (o: Occurrence, from: Place | null) => void; onMore: (o: Occurrence) => void;
}) {
  const p = usePalette();
  const check = useRef<Place>(null);
  const done = o.status === 'done';
  const glow = useState(() => new Animated.Value(0))[0];
  const wasDone = useRef(done);
  useEffect(() => {
    if (done && !wasDone.current) {
      glow.setValue(1);
      Animated.timing(glow, { toValue: 0, duration: 900, useNativeDriver: true }).start();
    }
    wasDone.current = done;
  }, [done, glow]);
  return (
    <>
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { marginHorizontal: -16, backgroundColor: color, opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0, 0.2] }) }]}
      />
      <PressableScale onPress={() => onTap(o, check.current)} onLongPress={() => onMore(o)} style={styles.item}>
        <Check ref={check} o={o} color={color} />
        <View style={{ flex: 1, minWidth: 0 }}>
          {late ? <T size={12} bold color={p.warn}>Yesterday, still open</T> : null}
          <T size={size.md} lines={2} muted={done} style={done ? styles.struck : undefined}>{o.taskName}</T>
          {metaOf(o) ? <T size={size.xs} muted lines={1}>{metaOf(o)}</T> : null}
        </View>
        {streak !== null && !late ? <Flame days={streak} /> : null}
        <Pressable accessibilityLabel={`More for ${o.taskName}`} hitSlop={10} onPress={() => onMore(o)} style={styles.more}>
          <Icon name="ellipsis-vertical" size={18} />
        </Pressable>
      </PressableScale>
    </>
  );
}

// Your own tasks: tap a row to tick it, hold it (or ⋯) for the rest.
export function MyTasks({ member, index, today, streakOf, onTap, onMore }: {
  member: Member; index: number; today: string; streakOf: (o: Occurrence) => number | null;
  onTap: (o: Occurrence, from: Place | null) => void; onMore: (o: Occurrence) => void;
}) {
  const p = usePalette();
  const color = memberColor(p, index);
  const list = [...member.yesterdayPending, ...member.items];
  return (
    <Card style={{ paddingVertical: 6 }}>
      {list.length === 0 ? <T size={size.sm} muted style={{ paddingVertical: 14 }}>Nothing is due today. Enjoy it.</T> : null}
      {list.map((o, i) => (
        <View key={o._id} style={i ? { borderTopWidth: 1, borderTopColor: p.track } : null}>
          <TaskRow o={o} color={color} late={o.date !== today} streak={streakOf(o)} onTap={onTap} onMore={onMore} />
        </View>
      ))}
    </Card>
  );
}

const SHOWN = 4;

// The other person's day, to look at only.
export function PartnerTasks({ member, index }: { member: Member; index: number }) {
  const p = usePalette();
  const color = memberColor(p, index);
  const [all, setAll] = useState(false);
  const list = all ? member.items : member.items.slice(0, SHOWN);
  return (
    <Card style={{ gap: 10 }}>
      <View style={styles.row}><Bar fraction={member.total ? member.done / member.total : 0} color={color} height={8} /></View>
      {member.items.length === 0 ? <T size={size.sm} muted>Nothing is due today.</T> : null}
      {list.map((o) => (
        <View key={o._id} style={styles.row}>
          <Check o={o} color={color} diameter={22} />
          <T size={size.sm} lines={1} muted={o.status === 'done'} style={[{ flex: 1 }, o.status === 'done' ? styles.struck : null]}>{o.taskName}</T>
          <T size={size.xs} muted style={styles.numbers}>{counterText(o) || o.time}</T>
        </View>
      ))}
      {member.items.length > SHOWN ? (
        <Pressable hitSlop={8} onPress={() => setAll((v) => !v)}>
          <T size={size.sm} bold color={p.text}>{all ? 'Show fewer' : `Show ${member.items.length - SHOWN} more`}</T>
        </Pressable>
      ) : null}
    </Card>
  );
}

export function WeekStrip({ board, onPick }: { board: Board; onPick: (date: string) => void }) {
  return (
    <Card style={{ paddingHorizontal: 8, paddingVertical: 12, gap: 4 }}>
      <View style={{ flexDirection: 'row' }}>
        {WEEK_LETTERS.map((d, i) => <T key={i} size={12} muted style={{ flex: 1, textAlign: 'center' }}>{d}</T>)}
      </View>
      <View style={{ flexDirection: 'row', gap: 2 }}>
        {board.weekDays.map((d) => (
          <DayCell
            key={d.date}
            date={d.date}
            today={board.today}
            counts={board.members.map((m) => (d.date === board.today ? countsNow(m) : countsOf(d.members[m.userId])))}
            onPress={onPick}
          />
        ))}
      </View>
    </Card>
  );
}

export function GoalCard({ goal, onAdd }: { goal: Goal; onAdd: (amount: number) => Promise<void> }) {
  const p = usePalette();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const value = Number(amount.replace(/,/g, ''));
  return (
    <View style={{ flex: 1 }}>
      <PressableScale onPress={() => setOpen(true)} containerStyle={{ flex: 1 }} style={{ flex: 1 }}>
        <Card style={{ flex: 1, justifyContent: 'space-between', gap: 8, padding: 14 }}>
          <View style={styles.row}>
            <Icon name="wallet-outline" size={16} />
            <T size={size.xs} muted lines={1} style={{ flex: 1 }}>{goal.name}</T>
          </View>
          <T bold size={size.lg} lines={1}>{shortNumber(goal.current)} <T size={size.xs} muted>of {shortNumber(goal.target)} {goal.unit}</T></T>
          <View style={styles.row}><Bar fraction={goal.percent / 100} color={p.good} height={8} /></View>
        </Card>
      </PressableScale>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={[styles.sheet, { backgroundColor: p.card, borderColor: p.glassBorder }]}>
            <T bold size={size.lg}>Add to {goal.name}</T>
            <TextInput
              value={amount}
              onChangeText={setAmount}
              keyboardType="numeric"
              placeholder={`Amount in ${goal.unit}`}
              placeholderTextColor={p.muted}
              autoFocus
              style={[styles.input, { color: p.text, borderColor: p.glassBorder, backgroundColor: p.glass }]}
            />
            <Button
              label={busy ? 'Saving…' : 'Add'}
              disabled={!Number.isFinite(value) || value === 0 || busy}
              onPress={async () => {
                setBusy(true);
                await onAdd(value);
                setBusy(false);
                setAmount('');
                setOpen(false);
              }}
            />
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

export function ItemSheet({ item, excusesLeft, onClose, onAction, onStreak }: {
  item: Occurrence | null; excusesLeft: number;
  onClose: () => void; onAction: (action: Action, amount?: number) => void; onStreak?: () => void;
}) {
  const p = usePalette();
  if (!item) return null;
  const options: { label: string; action: Action; amount?: number; kind?: 'primary' | 'ghost' | 'danger'; disabled?: boolean }[] = [
    { label: 'Done', action: 'done', kind: 'primary' },
    ...(item.target > 1 ? [
      { label: '+1', action: 'progress' as Action, amount: 1, kind: 'ghost' as const },
      { label: '−1', action: 'progress' as Action, amount: -1, kind: 'ghost' as const, disabled: item.progress <= 0 },
    ] : []),
    { label: 'Not done', action: 'missed', kind: 'danger' },
    { label: `Excuse (${excusesLeft} left)`, action: 'excused', kind: 'ghost', disabled: excusesLeft <= 0 && item.status !== 'excused' },
    { label: 'Undo', action: 'undo', kind: 'ghost', disabled: item.status === 'pending' && item.progress === 0 },
  ];
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={[styles.sheet, { backgroundColor: p.card, borderColor: p.glassBorder }]}>
          <View style={[styles.grabber, { backgroundColor: p.border }]} />
          <T bold size={size.lg}>{item.taskName}</T>
          <T size={size.sm} muted>{[item.area, item.time, counterText(item), item.mode === 'pooled' ? 'shared result' : ''].filter(Boolean).join(' · ')}</T>
          <View style={{ gap: 10, marginTop: 10 }}>
            {options.map((o) => (
              <Button key={o.label} label={o.label} kind={o.kind} disabled={o.disabled} onPress={() => { onAction(o.action, o.amount); onClose(); }} />
            ))}
            {onStreak ? <Button label="See streak and stats" kind="ghost" onPress={() => { onClose(); onStreak(); }} /> : null}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  duel: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  side: { flex: 1, minWidth: 0, alignItems: 'center', gap: 2 },
  stats: { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, paddingTop: 12, marginHorizontal: -4 },
  rule: { width: 1, height: 26 },
  numbers: { fontVariant: ['tabular-nums'] },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11 },
  struck: { textDecorationLine: 'line-through' },
  more: { width: 22, height: 32, alignItems: 'flex-end', justifyContent: 'center' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' },
  sheet: { padding: 22, paddingBottom: 36, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderWidth: 1, gap: 6 },
  grabber: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, marginBottom: 10 },
  input: { height: 54, borderWidth: 1, borderRadius: 14, paddingHorizontal: 16, fontSize: size.md, marginVertical: 8 },
});
