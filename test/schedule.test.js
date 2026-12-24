const { at, ZEN, LILY } = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const time = require('../bot/utils/time');
const { isScheduledOn, streakFrom, nextState, closedStatus, assigneesOf } = require('../bot/services/schedule');

test('day keys follow Addis Ababa, not the server clock', () => {
  // 22:30 UTC on the 17th is already 01:30 on the 18th in Addis.
  assert.equal(time.toDateKey(new Date('2026-10-17T22:30:00Z')), '2026-10-18');
  assert.equal(time.localParts(new Date('2026-10-17T22:30:00Z')).time, '01:30');
});

test('a day runs 06:00 to 06:00: after midnight it is still the day before', () => {
  assert.equal(time.todayKey(at('2026-12-08', '00:30')), '2026-12-07'); // Tue 00:30 is still Monday
  assert.equal(time.todayKey(at('2026-12-08', '05:59')), '2026-12-07');
  assert.equal(time.todayKey(at('2026-12-08', '06:00')), '2026-12-08');
  // ...and Monday stays open for ticks until exactly then.
  assert.equal(time.isDayOpen('2026-12-07', at('2026-12-08', '05:59')), true);
  assert.equal(time.isDayOpen('2026-12-07', at('2026-12-08', '06:00')), false);
});

test('weeks run Monday to Sunday', () => {
  assert.equal(time.weekKeyOf('2026-10-18'), '2026-10-12'); // Sunday
  assert.equal(time.weekKeyOf('2026-10-19'), '2026-10-19'); // Monday
  assert.equal(time.addDays('2026-12-31', 1), '2027-01-01');
});

test('a day stays open until 06:00 the next morning', () => {
  assert.equal(time.isDayOpen('2026-10-17', at('2026-10-18', '05:59')), true);
  assert.equal(time.isDayOpen('2026-10-17', at('2026-10-18', '06:00')), false);
  assert.equal(time.latestClosableDay(at('2026-10-18', '05:59')), '2026-10-16');
  assert.equal(time.latestClosableDay(at('2026-10-18', '06:00')), '2026-10-17');
});

test('zonedInstant maps local wall-clock time to the right instant', () => {
  assert.equal(time.zonedInstant('2026-10-18', '06:00').toISOString(), '2026-10-18T03:00:00.000Z');
});

const task = (over) => ({
  type: 'daily', schedule: { time: '08:00' }, createdAt: at('2026-10-01', '07:00'), assignedTo: [ZEN, LILY], ...over,
});

test('recurring tasks start on their creation day, or the next day if created after their time', () => {
  assert.equal(isScheduledOn(task(), '2026-09-30'), false);
  assert.equal(isScheduledOn(task(), '2026-10-01'), true);
  const late = task({ createdAt: at('2026-10-01', '09:00') });
  assert.equal(isScheduledOn(late, '2026-10-01'), false);
  assert.equal(isScheduledOn(late, '2026-10-02'), true);
});

test('weekly tasks only fall on their weekdays; flexible never generates', () => {
  const mwf = task({ type: 'weekly', schedule: { time: '08:00', days: [1, 3, 5] } });
  assert.equal(isScheduledOn(mwf, '2026-10-19'), true);  // Monday
  assert.equal(isScheduledOn(mwf, '2026-10-20'), false); // Tuesday
  assert.equal(isScheduledOn(task({ type: 'flexible' }), '2026-10-19'), false);
});

test('one-time tasks fall on their date, even if created after their time that day', () => {
  const t = task({ type: 'one-time', schedule: { time: '08:00', date: new Date('2026-10-20T00:00:00Z') }, createdAt: at('2026-10-20', '10:00') });
  assert.equal(isScheduledOn(t, '2026-10-20'), true);
  assert.equal(isScheduledOn(t, '2026-10-21'), false);
});

test('a repeating task with an end date runs from its start day to its end day, inclusive', () => {
  const week = task({ startDate: '2026-12-24', endDate: '2026-12-30' });
  assert.equal(isScheduledOn(week, '2026-12-23'), false);
  assert.equal(isScheduledOn(week, '2026-12-24'), true);
  assert.equal(isScheduledOn(week, '2026-12-30'), true);
  assert.equal(isScheduledOn(week, '2026-12-31'), false);
  const someDays = task({ type: 'weekly', schedule: { time: '19:00', days: [0, 2, 4, 6] }, startDate: '2026-12-24', endDate: '2026-12-30' });
  assert.equal(isScheduledOn(someDays, '2026-12-29'), true);  // Tuesday
  assert.equal(isScheduledOn(someDays, '2026-12-30'), false); // Wednesday
  assert.equal(isScheduledOn(someDays, '2026-12-31'), false); // Thursday, after the end
});

test('only members can be assignees', () => {
  assert.deepEqual(assigneesOf({ assignedTo: [ZEN, '999'] }), [ZEN]);
  assert.deepEqual(assigneesOf({ assignedTo: [], createdBy: LILY }), [LILY]);
});

test('streaks count scheduled days, so Mon/Wed/Fri tasks can build one', () => {
  const s = (date, status) => ({ date, status });
  assert.equal(streakFrom([s('2026-10-12', 'done'), s('2026-10-14', 'done'), s('2026-10-16', 'done')]), 3);
  assert.equal(streakFrom([s('2026-10-14', 'ignored'), s('2026-10-16', 'done'), s('2026-10-19', 'pending')]), 1);
  assert.equal(streakFrom([s('2026-10-14', 'done'), s('2026-10-16', 'excused'), s('2026-10-17', 'void')]), 1);
});

test('state changes: switching an answer recomputes the penalty', () => {
  assert.deepEqual(nextState({ progress: 0, target: 1 }, 'missed'), { status: 'missed', progress: 0, penalty: 10 });
  assert.deepEqual(nextState({ progress: 0, target: 1, status: 'missed' }, 'done'), { status: 'done', progress: 1, penalty: 0 });
  assert.deepEqual(nextState({ progress: 1, target: 2 }, 'progress'), { status: 'done', progress: 2, penalty: 0 });
  assert.deepEqual(nextState({ progress: 0, target: 2 }, 'progress'), { status: 'pending', progress: 1, penalty: 0 });
  assert.deepEqual(nextState({ progress: 0, target: 1 }, 'excused'), { status: 'excused', progress: 0, penalty: 0 });
});

test('closing: nothing at all is ignored, partial progress is missed', () => {
  assert.equal(closedStatus({ progress: 0 }), 'ignored');
  assert.equal(closedStatus({ progress: 1 }), 'missed');
});

test('score: start on 100, each day worth 15 split over that day\'s tasks, no floor', () => {
  const { scoreFrom, costOf } = require('../bot/services/schedule');
  const day = (date, status, extra = {}) => ({ date, status, target: 1, progress: 0, ...extra });
  const today = '2026-10-14';
  const rows = [
    day('2026-10-12', 'done'),
    day('2026-10-12', 'ignored'), // 1 of 2 that day: 15 / 2 = 7.5
    day('2026-10-13', 'missed'), // said No, 1 of 2 (the excused one still counts): 10 / 2 = 5
    day('2026-10-13', 'excused'),
    day('2026-10-13', 'void'),
    day('2026-10-14', 'pending'), // would be ignored: 7.5
    day('2026-10-14', 'pending', { target: 2, progress: 1 }), // would be missed: 5
    day('2026-10-15', 'pending'), // tomorrow: not due yet
    day('2026-10-16', 'done'), // finished early: counts
  ];
  const s = scoreFrom(rows, today);
  assert.equal(s.due, 6);
  assert.equal(s.done, 2);
  assert.equal(s.excused, 1);
  assert.equal(s.percent, Math.round((100 * 2.5) / 6));
  assert.equal(s.lost, 12.5);
  assert.equal(s.points, 87.5);
  assert.equal(s.atStake, 12.5);
  assert.deepEqual(scoreFrom([], today), {
    points: 100, start: 100, lost: 0, atStake: 0, percent: 0, due: 0, done: 0, missed: 0, ignored: 0, excused: 0, pending: 0,
  });

  // Fairness: the same 2 skipped tasks cost more out of 5 than out of 7.
  assert.equal(Math.round(2 * costOf('ignored', 5) * 10) / 10, 6);
  assert.equal(Math.round(2 * costOf('ignored', 7) * 10) / 10, 4.3);
  // A whole day ignored costs 15 whatever the number of tasks.
  const wholeDay = (n) => scoreFrom(Array.from({ length: n }, () => day('2026-10-12', 'ignored')), today).lost;
  assert.equal(wholeDay(5), 15);
  assert.equal(wholeDay(7), 15);
  // A whole week ignored goes below zero, so there is still a lower score.
  const week = ['12', '13', '14', '15', '16', '17', '18'].map((d) => day(`2026-10-${d}`, 'ignored'));
  assert.equal(scoreFrom(week, '2026-10-18').points, -5);
});
