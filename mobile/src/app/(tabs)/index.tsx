// Today: the two of you around the ring, your tasks to tick, the other
// person's list, the week, and the savings goal and next deadline.
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTick } from '../../components/celebrate';
import { usePull } from '../../components/pull';
import { DuelCard, GoalCard, ItemSheet, MyTasks, PartnerTasks, WeekStrip } from '../../components/today';
import { Card, FadeIn, Icon, ScreenHeader, SectionTitle, T } from '../../components/ui';
import { contribute } from '../../lib/api';
import { longDate, shortDate } from '../../lib/dates';
import { useHabits } from '../../lib/remote';
import { useStore } from '../../lib/store';
import { type as size, usePalette } from '../../lib/theme';
import type { Occurrence } from '../../lib/types';
import { downloadPageUrl, useUpdateCheck } from '../../lib/updates';

const greeting = (time: string) => {
  const h = Number(time.slice(0, 2));
  return h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
};

export default function TodayScreen() {
  const p = usePalette();
  const { board, session, me, partner, error, refreshing, syncing, refresh } = useStore();
  const tick = useTick();
  const pull = usePull();
  const { report } = useHabits();
  const update = useUpdateCheck();
  const [sheet, setSheet] = useState<Occurrence | null>(null);

  const allDone = !!me && me.total > 0 && me.done === me.total;

  const habitOf = useMemo(() => {
    const map = new Map<string, NonNullable<typeof report>['habits'][number]>();
    report?.habits.forEach((h) => h.taskIds.forEach((id) => map.set(id, h)));
    return map;
  }, [report]);

  if (!board || !session || !me) {
    return (
      <SafeAreaView style={styles.fill}>
        <ScrollView contentContainerStyle={[styles.center, { flexGrow: 1, gap: 6, padding: 30 }]} refreshControl={pull}>
          {error ? (
            <>
              <T muted style={{ textAlign: 'center' }}>{error}</T>
              <T size={size.sm} muted style={{ textAlign: 'center' }}>Pull down to try again.</T>
            </>
          ) : <ActivityIndicator color={p.text} size="large" />}
        </ScrollView>
      </SafeAreaView>
    );
  }

  const next = board.deadlines[0];
  const goal = board.goals[0];
  const indexOf = (userId: string) => board.members.findIndex((m) => m.userId === userId);
  const left = me.items.filter((o) => o.status === 'pending').length + me.yesterdayPending.filter((o) => o.status === 'pending').length;
  const openHabit = (o: Occurrence) => {
    const habit = habitOf.get(o.taskId);
    if (habit) router.push({ pathname: '/habit/[key]', params: { key: habit.key } });
  };

  return (
    <SafeAreaView edges={['top']} style={styles.fill}>
      <ScrollView
        contentContainerStyle={styles.page}
        showsVerticalScrollIndicator={false}
        refreshControl={pull}
      >
        <ScreenHeader over={longDate(board.today)} title={allDone ? 'All done today' : `${greeting(board.now)}, ${session.user.name.split(' ')[0]}`}>
          <Pressable accessibilityLabel="Refresh" hitSlop={10} onPress={refresh} style={styles.sync}>
            {syncing || error ? <T size={size.xs} color={error ? p.warn : p.muted}>{syncing ? `saving ${syncing}` : 'offline'}</T> : null}
            {refreshing ? <ActivityIndicator size="small" color={p.muted} style={{ width: 20 }} /> : <Icon name="sync" size={20} color={error ? p.warn : p.muted} />}
          </Pressable>
        </ScreenHeader>

        {update.available && update.release ? (
          <Pressable onPress={() => Linking.openURL(downloadPageUrl())} style={[styles.update, { backgroundColor: p.good }]}>
            <Icon name="arrow-up-circle" size={20} color="#fff" />
            <T size={size.sm} bold color="#fff" style={{ flex: 1 }}>Lizen {update.release.version} is ready</T>
            <T size={size.sm} bold color="#fff">Get it</T>
          </Pressable>
        ) : null}

        <FadeIn><DuelCard board={board} me={me} /></FadeIn>

        <FadeIn delay={60} style={{ gap: 8 }}>
          <SectionTitle right={left ? `${left} left` : me.total ? 'all done' : undefined}>Your tasks</SectionTitle>
          <MyTasks
            member={me}
            index={indexOf(me.userId)}
            today={board.today}
            streakOf={(o) => habitOf.get(o.taskId)?.people[o.userId]?.streak ?? null}
            onTap={(o, from) => (o.status === 'missed' || o.status === 'ignored' || o.status === 'excused' ? setSheet(o) : tick(o, undefined, 1, from))}
            onMore={setSheet}
          />
        </FadeIn>

        <FadeIn delay={120} style={{ gap: 8 }}>
          <SectionTitle>This week</SectionTitle>
          <WeekStrip board={board} onPick={(date) => router.navigate({ pathname: '/calendar', params: { date, at: String(Date.now()) } })} />
        </FadeIn>

        {partner ? (
          <FadeIn delay={180} style={{ gap: 8 }}>
            <SectionTitle right={`${partner.done} of ${partner.total} done`}>{`${partner.name}’s day`}</SectionTitle>
            <PartnerTasks member={partner} index={indexOf(partner.userId)} />
          </FadeIn>
        ) : null}

        {goal || next ? (
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
            {goal ? (
              <GoalCard goal={goal} onAdd={async (amount) => { await contribute(session, goal._id, amount); await refresh(); }} />
            ) : null}
            {next ? (
              <Card style={{ flex: 1, justifyContent: 'space-between', gap: 8, padding: 14 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Icon name="flag-outline" size={16} />
                  <T size={size.xs} muted lines={1} style={{ flex: 1 }}>Next deadline</T>
                </View>
                <T size={size.sm} bold lines={2}>{next.name}</T>
                <T size={size.xs} bold={next.daysLeft <= 2} color={next.daysLeft <= 2 ? p.danger : p.muted}>
                  {next.daysLeft === 0 ? 'Today' : next.daysLeft === 1 ? 'Tomorrow' : `${shortDate(next.date)}, ${next.daysLeft} days`}
                </T>
              </Card>
            ) : null}
          </View>
        ) : null}
      </ScrollView>

      <ItemSheet
        item={sheet}
        excusesLeft={me.excusesLeft}
        onClose={() => setSheet(null)}
        onAction={(action, amount) => sheet && tick(sheet, action, amount)}
        onStreak={sheet && habitOf.has(sheet.taskId) ? () => openHabit(sheet) : undefined}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: 'transparent' },
  center: { alignItems: 'center', justifyContent: 'center' },
  page: { padding: 14, gap: 12, paddingBottom: 28 },
  sync: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8 },
  update: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 11 },
});
