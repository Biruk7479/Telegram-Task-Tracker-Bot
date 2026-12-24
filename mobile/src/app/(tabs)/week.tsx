// This week's scores with every penalty listed, last week's result, the dares
// and how points work.
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DaresCard } from '../../components/dares';
import { usePull } from '../../components/pull';
import { Avatar, Bar, Card, Icon, ScreenHeader, T } from '../../components/ui';
import { fetchWeek } from '../../lib/api';
import { shortDate } from '../../lib/dates';
import { useRemote } from '../../lib/remote';
import { useStore } from '../../lib/store';
import { memberColor, type as size, usePalette } from '../../lib/theme';
import type { WeekReport } from '../../lib/types';

const SHOWN = 5;

function ScoreCard({ m, index, start }: { m: WeekReport['members'][number]; index: number; start: number }) {
  const p = usePalette();
  const [all, setAll] = useState(false);
  const color = memberColor(p, index);
  const lost = [...m.penalties].reverse();
  return (
    <Card style={{ gap: 12 }}>
      <View style={styles.row}>
        <Avatar name={m.name} color={color} diameter={32} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T bold lines={1}>{m.name}</T>
          <T size={size.xs} muted lines={1}>{[
            m.score ? `${m.score.done} of ${m.score.due} done` : '',
            `${m.excusesLeft} excuse${m.excusesLeft === 1 ? '' : 's'} left`,
          ].filter(Boolean).join(' · ')}</T>
        </View>
        <T size={size.xl} bold style={{ fontVariant: ['tabular-nums'] }}>{m.xp}</T>
      </View>
      <View style={styles.row}><Bar fraction={Math.max(0, m.xp) / start} color={color} height={10} /></View>
      {m.score?.atStake ? <T size={size.sm} muted>{m.score.atStake} more at stake if today’s tasks stay unticked</T> : null}
      {lost.length === 0 ? <T size={size.sm} muted>Nothing lost this week.</T> : (
        <View style={{ gap: 8 }}>
          {(all ? lost : lost.slice(0, SHOWN)).map((x) => (
            <View key={x._id} style={styles.row}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T size={size.sm} lines={1}>{x.taskName}</T>
                <T size={12} muted>{shortDate(x.date)}, {x.progress ? `${x.progress} of ${x.target}` : x.status === 'ignored' ? 'left unticked' : 'said no'}</T>
              </View>
              <T size={size.sm} bold color={p.danger}>−{x.cost ?? x.penalty}</T>
            </View>
          ))}
          {lost.length > SHOWN ? (
            <Pressable hitSlop={8} onPress={() => setAll((v) => !v)}><T size={size.sm} bold>{all ? 'Show fewer' : `Show all ${lost.length}`}</T></Pressable>
          ) : null}
        </View>
      )}
    </Card>
  );
}

export default function WeekScreen() {
  const p = usePalette();
  const { session, board } = useStore();
  const pull = usePull();
  const { data: week } = useRemote<WeekReport>('week', fetchWeek);
  const [showRules, setShowRules] = useState(false);

  const rules = board?.rules;
  const last = board?.lastWeek;
  const nameOf = (id?: string) => last?.scores.find((s) => s.userId === id)?.name ?? '';

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: 'transparent' }}>
      <ScrollView
        contentContainerStyle={styles.page}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={pull}
      >
        <ScreenHeader
          over={week ? `Since ${shortDate(week.weekKey)}, settles Monday 0${rules?.closeHour ?? 6}:00` : undefined}
          title="This week"
        />
        {!week ? <ActivityIndicator color={p.muted} style={{ marginVertical: 30 }} /> : null}
        {(week?.members ?? []).map((m, i) => <ScoreCard key={m.userId} m={m} index={i} start={rules?.startXp ?? 100} />)}

        {last ? (
          <Card style={{ gap: 6 }}>
            <View style={styles.row}>
              <Icon name="trophy" size={20} color={p.warn} />
              <T bold style={{ flex: 1 }} lines={1}>{last.isTie ? 'Last week was a tie' : `${nameOf(last.winner)} won last week`}</T>
            </View>
            {last.isTie ? <T size={size.sm} muted>You both leveled up.</T>
              : last.reward ? <T size={size.sm}>{nameOf(last.loser)}’s dare: {last.reward}</T> : null}
            <T size={size.sm} muted>{last.scores.map((s) => `${s.name} ${s.xp}`).join(' · ')}</T>
          </Card>
        ) : null}

        {session ? <DaresCard session={session} /> : null}

        {rules ? (
          <Card style={{ gap: 8 }}>
            <Pressable accessibilityRole="button" onPress={() => setShowRules((v) => !v)} style={styles.row}>
              <T bold style={{ flex: 1 }}>How points work</T>
              <Icon name={showRules ? 'chevron-up' : 'chevron-down'} size={18} />
            </Pressable>
            {showRules ? (
              <>
            <T size={size.sm}>You both start the week on {rules.startXp} points. The lower score on Monday 0{rules.closeHour}:00 gets a dare.</T>
            <T size={size.sm}>Each day is worth {rules.penalty?.ignored ?? 15} points, shared out over your tasks that day: with 5 tasks each is worth 3, with 7 about 2.1.</T>
            <T size={size.sm}>Still unticked when the day closes at 0{rules.closeHour}:00: you lose that task&apos;s whole share.</T>
            <T size={size.sm}>Said No, or a counter short of its target: you lose ⅔ of it.</T>
            <T size={size.sm}>Done or excused ({rules.excusesPerWeek} a week): nothing lost.</T>
            <View style={[styles.example, { backgroundColor: p.glass, borderColor: p.border }]}>
              <T size={size.xs} bold muted>EXAMPLE</T>
              <T size={size.sm}>Zen has 7 tasks and ignores 2: 100 − 2.1 − 2.1 = 95.7</T>
              <T size={size.sm}>Lily has 5, says No to one and ignores one: 100 − 2 − 3 = 95</T>
              <T size={size.xs} muted>Both skipped 2, but 2 of 5 is more of a day than 2 of 7. Ignoring a whole day costs anyone 15.</T>
            </View>
              </>
            ) : null}
          </Card>
        ) : null}

      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  example: { borderWidth: 1, borderRadius: 12, padding: 10, gap: 2, marginTop: 4 },
  page: { padding: 14, gap: 12, paddingBottom: 28 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
