// Integration tests against a real MongoDB. Skipped unless TEST_MONGODB_URI is set:
//   docker run -d --rm --name duo-test-mongo -p 127.0.0.1:27099:27017 mongo:7
//   TEST_MONGODB_URI=mongodb://127.0.0.1:27099/duo_test npm test
const { at, ZEN, LILY } = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const skip = !process.env.TEST_MONGODB_URI && 'TEST_MONGODB_URI not set';

const models = require('../bot/database/models');
const { Task, User, Occurrence, WeekResult, Meta } = models;
const occ = require('../bot/services/occurrenceService');

// Monday 2026-10-12 … Sunday 2026-10-18
const MON = '2026-10-12';
const TUE = '2026-10-13';
const SUN = '2026-10-18';

const makeTask = (over = {}) => Task.create({
  name: 'Bible', type: 'daily', schedule: { time: '21:00' }, createdBy: ZEN,
  assignedTo: [ZEN, LILY], createdAt: at('2026-10-01'), ...over,
});

const get = (taskId, userId, date) => Occurrence.findOne({ taskId, userId, date }).lean();

test('occurrences', { skip }, async (t) => {
  await mongoose.connect(process.env.TEST_MONGODB_URI);
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(models).map((m) => m.syncIndexes()));
  await User.create([{ telegramId: ZEN, username: 'Zen' }, { telegramId: LILY, username: 'Lily' }]);

  t.after(() => mongoose.disconnect());
  t.beforeEach(async () => {
    await Promise.all([Task, Occurrence, WeekResult, Meta, models.XpAdjustment].map((m) => m.deleteMany({})));
    await User.updateMany({}, { level: 1, pendingRewards: [] });
  });

  await t.test('ensureDay is idempotent: one row per task, person and day', async () => {
    const task = await makeTask();
    await occ.ensureDay(MON, at(MON));
    await occ.ensureDay(MON, at(MON));
    assert.equal(await Occurrence.countDocuments({ taskId: task._id }), 2);
  });

  await t.test('double taps are harmless and switching an answer changes the score', async () => {
    const task = await makeTask();
    const now = at(MON, '21:05');
    await occ.mark({ taskId: task._id, userId: ZEN, date: MON, action: 'missed', now });
    await occ.mark({ taskId: task._id, userId: ZEN, date: MON, action: 'missed', now });
    assert.equal(await occ.weeklyXp(ZEN, MON), 90, 'a No costs 10, once');
    assert.equal(await Occurrence.countDocuments({ taskId: task._id, userId: ZEN }), 1);

    await occ.mark({ taskId: task._id, userId: ZEN, date: MON, action: 'done', now });
    assert.equal(await occ.weeklyXp(ZEN, MON), 100);
    assert.equal((await User.findOne({ telegramId: ZEN })).weeklyXp, 100, 'cache refreshed');
  });

  await t.test('closing: unanswered tasks are ignored, partial counters missed with partial credit', async () => {
    const bible = await makeTask();
    const jobs = await makeTask({ name: 'Job apps', target: 2, unit: 'apps' });
    await occ.ensureDay(MON, at(MON, '08:00'));
    await occ.mark({ taskId: bible._id, userId: ZEN, date: MON, action: 'done', now: at(MON, '21:00') });
    await occ.mark({ taskId: jobs._id, userId: ZEN, date: MON, action: 'progress', now: at(MON, '20:00') });

    const closed = await occ.closeDay(MON, at(TUE, '06:00'));
    assert.equal(closed.length, 3); // Zen jobs, Lily bible, Lily jobs
    assert.equal((await get(jobs._id, ZEN, MON)).status, 'missed');
    assert.equal((await get(bible._id, LILY, MON)).status, 'ignored');
    assert.equal(await occ.weeklyXp(ZEN, MON), 95); // counter short, 1 of 2 tasks: 10 / 2
    assert.equal(await occ.weeklyXp(LILY, MON), 85); // the whole day never answered: 15
    assert.equal((await get(bible._id, LILY, MON)).penalty, 15);
  });

  await t.test('a closed day cannot be changed; yesterday stays open until 06:00', async () => {
    const task = await makeTask();
    await occ.mark({ taskId: task._id, userId: ZEN, date: MON, action: 'done', now: at(TUE, '05:30') });
    await assert.rejects(
      occ.mark({ taskId: task._id, userId: LILY, date: MON, action: 'done', now: at(TUE, '06:01') }),
      { status: 409 },
    );
  });

  await t.test('days the server was down are void, not penalized', async () => {
    const task = await makeTask();
    await Meta.create({ key: 'lastClosedDay', value: '2026-10-10' });
    // Server comes back Tuesday 10:00: Sunday 11th and Monday 12th close with nothing generated.
    await occ.closeDueDays(at(TUE, '10:00'));
    const rows = await Occurrence.find({ taskId: task._id }).lean();
    assert.equal(rows.length, 4);
    assert.ok(rows.every((r) => r.status === 'void' && r.penalty === 0));
    assert.equal(await occ.getMeta('lastClosedDay'), MON);
  });

  await t.test('excuses: do not count, limited per week, and only your own count', async () => {
    const a = await makeTask({ name: 'A', mode: 'pooled' });
    const b = await makeTask({ name: 'B' });
    const c = await makeTask({ name: 'C' });
    const now = at(MON, '09:00');
    await occ.mark({ taskId: a._id, userId: LILY, date: MON, action: 'excused', now }); // pooled, Lily's excuse
    assert.equal(await occ.excusesLeft(ZEN, MON), 2, "Lily's pooled excuse does not use Zen's");
    await occ.mark({ taskId: b._id, userId: ZEN, date: MON, action: 'excused', now });
    await occ.mark({ taskId: c._id, userId: ZEN, date: MON, action: 'excused', now });
    await assert.rejects(
      occ.mark({ taskId: b._id, userId: ZEN, date: TUE, action: 'excused', now: at(TUE) }),
      { status: 409 },
    );
    const score = await occ.weekScore(ZEN, MON, at(MON, '10:00'));
    assert.equal(score.due, 0, 'excused tasks are left out of the score');
    assert.equal(score.excused, 3);
  });

  await t.test('pooled tasks share one result', async () => {
    const task = await makeTask({ name: 'AAR event', mode: 'pooled' });
    await occ.mark({ taskId: task._id, userId: LILY, date: MON, action: 'done', now: at(MON) });
    assert.equal((await get(task._id, ZEN, MON)).status, 'done');
    assert.equal((await get(task._id, ZEN, MON)).resolvedBy, LILY);
  });

  await t.test('deleting a task voids its open occurrences and keeps history', async () => {
    const task = await makeTask();
    await occ.ensureDay(MON, at(MON));
    await occ.mark({ taskId: task._id, userId: ZEN, date: MON, action: 'done', now: at(MON) });
    task.active = false;
    await task.save();
    await occ.resyncTask(task, at(MON, '10:00'));
    assert.equal((await get(task._id, ZEN, MON)).status, 'done', 'history kept');
    assert.equal((await get(task._id, LILY, MON)).status, 'void', 'not penalized at close');
  });

  await t.test('rescheduling voids days the task no longer falls on', async () => {
    const task = await makeTask();
    await occ.ensureDay(MON, at(MON, '08:00'));
    task.type = 'weekly';
    task.schedule = { time: '21:00', days: [3] }; // Wednesdays only
    await task.save();
    await occ.resyncTask(task, at(MON, '09:00'));
    assert.equal((await get(task._id, ZEN, MON)).status, 'void');
  });

  await t.test('a week settles exactly once, after Sunday closes', async () => {
    const task = await makeTask();
    await Meta.create([{ key: 'settleFromWeek', value: MON }, { key: 'lastClosedDay', value: '2026-10-11' }]);
    for (let d = MON; d <= SUN; d = require('../bot/utils/time').addDays(d, 1)) {
      await occ.ensureDay(d, at(d, '00:01')); // the scheduler's midnight tick
      await occ.mark({ taskId: task._id, userId: ZEN, date: d, action: 'done', now: at(d) });
    }
    // Lily answers nothing all week.
    await occ.closeDueDays(at(SUN, '23:00'));
    assert.deepEqual(await occ.settleWeeks(at(SUN, '23:00')), [], 'Sunday still open');

    const monday = at('2026-10-19', '06:00');
    await occ.closeDueDays(monday);
    const [result] = await occ.settleWeeks(monday);
    assert.equal(result.winner, 'Zen');
    assert.equal(result.winnerXp, 100); // 7 of 7 done, nothing lost
    assert.equal(result.loserXp, 100 - 7 * 15); // 7 days never answered: -5, below zero
    assert.equal(typeof result.reward, 'string', 'a dare from the list');
    assert.deepEqual(await occ.settleWeeks(monday), [], 'never twice');
    assert.equal((await User.findOne({ telegramId: ZEN })).level, 2);
    assert.equal((await User.findOne({ telegramId: LILY })).pendingRewards.length, 1);
  });

  await t.test('a task with an end date archives itself once its last day closes, keeping history', async () => {
    const task = await makeTask({ startDate: MON, endDate: TUE });
    const oneTime = await makeTask({ type: 'one-time', schedule: { time: '21:00', date: new Date(`${TUE}T00:00:00Z`) } });
    await occ.ensureDay(TUE, at(TUE, '08:00'));
    await occ.mark({ taskId: task._id, userId: ZEN, date: TUE, action: 'done', now: at(TUE, '21:00') });

    assert.equal(await occ.archiveFinished(at('2026-10-14', '05:59')), 0, 'Tuesday is still open');
    assert.equal(await occ.archiveFinished(at('2026-10-14', '06:00')), 2);
    assert.equal((await Task.findById(task._id)).active, false);
    assert.equal((await Task.findById(oneTime._id)).active, false);
    assert.equal((await get(task._id, ZEN, TUE)).status, 'done');
  });

  await t.test('the calendar shows what really happened, and what is coming', async () => {
    const task = await makeTask();
    const other = await makeTask({ name: 'Run', schedule: { time: '07:00' }, assignedTo: [ZEN] });
    await makeTask({ name: 'Church', type: 'weekly', schedule: { time: '09:00', days: [0] } });
    await occ.ensureDay(MON, at(MON, '08:00'));
    await occ.mark({ taskId: task._id, userId: ZEN, date: MON, action: 'done', now: at(MON, '21:00') });
    await occ.closeDay(MON, at(TUE, '06:00'));
    // A reset stops counting the miss but keeps what it was.
    await Occurrence.updateMany({ date: MON, status: 'ignored' }, { $set: { status: 'void', voidedFrom: 'ignored', penalty: 0 } });

    const days = await occ.history(MON, SUN, at(TUE, '12:00'));
    assert.equal(days.length, 7);
    const mon = days[0].members[ZEN];
    assert.deepEqual([mon.state, mon.done, mon.total, mon.failed, mon.waived], ['partial', 1, 2, 0, 1], 'not a perfect day');
    assert.deepEqual(mon.items.map((o) => [o.taskName, o.status, !!o.waived]), [['Run', 'ignored', true], ['Bible', 'done', false]]);
    assert.equal(days[0].members[LILY].state, 'none');
    assert.equal(days[0].members[LILY].items.length, 1, 'still listed');
    assert.equal(days[1].members[ZEN].state, 'open');
    const sun = days[6];
    assert.equal(sun.date, SUN);
    assert.deepEqual([sun.members[ZEN].state, sun.members[ZEN].total, sun.members[LILY].total], ['future', 3, 2]);
    assert.deepEqual(sun.members[LILY].items.map((o) => [o.taskName, o.status]), [['Church', 'planned'], ['Bible', 'planned']]);
    // The same coming day opened on its own is not empty.
    const view = await occ.dayView(SUN, at(TUE, '12:00'));
    assert.deepEqual(view.find((m) => m.userId === ZEN).items.map((o) => o.taskName), ['Run', 'Church', 'Bible']);
    assert.equal(await Occurrence.countDocuments({ date: SUN }), 0, 'looking ahead creates nothing');
    assert.equal(await occ.sharedStreak(at(TUE, '12:00')), 0, 'a reset day is not a day finished together');
    assert.equal(await occ.weeklyXp(ZEN, MON), 100);
    void other;
  });

  await t.test('habits: one graph per task name, with streaks from what was tracked', async () => {
    const mwf = await makeTask({ name: 'IELTS', type: 'weekly', schedule: { time: '19:00', days: [1, 3, 5] } });
    const extra = await makeTask({ name: 'ielts ', type: 'weekly', schedule: { time: '19:00', days: [2] }, startDate: MON, endDate: SUN });
    await makeTask({ name: 'Old', active: false });
    await makeTask({ name: 'Letter', type: 'one-time', schedule: { time: '09:00', date: new Date(`${TUE}T00:00:00Z`) } });
    await occ.ensureDay(MON, at(MON, '08:00'));
    await occ.mark({ taskId: mwf._id, userId: ZEN, date: MON, action: 'done', now: at(MON, '20:00') });
    await occ.closeDay(MON, at(TUE, '06:00'));
    await occ.ensureDay(TUE, at(TUE, '08:00'));
    await occ.mark({ taskId: extra._id, userId: ZEN, date: TUE, action: 'done', now: at(TUE, '20:00') });

    const report = await occ.habitReport(at(TUE, '21:00'));
    assert.deepEqual(report.habits.map((x) => x.name), ['IELTS'], 'no one-time or deleted tasks');
    const { people, taskIds, taskId } = report.habits[0];
    assert.equal(String(taskId), String(mwf._id), 'the lasting task stands for the habit');
    assert.equal(taskIds.length, 2);
    assert.deepEqual([people[ZEN].from, people[ZEN].days, people[ZEN].streak, people[ZEN].best], [MON, 'DD', 2, 2]);
    assert.deepEqual([people[LILY].days, people[LILY].streak, people[LILY].rate], ['MO', 0, 0]);
    assert.equal(people[ZEN].next, '2026-10-14');
    const zen = report.members.find((m) => m.userId === ZEN);
    assert.deepEqual([zen.from, zen.days, zen.streak], [MON, '42', 2]);
  });

  await t.test('marking requires membership and assignment', async () => {
    const task = await makeTask({ assignedTo: [ZEN] });
    await assert.rejects(occ.mark({ taskId: task._id, userId: LILY, date: MON, action: 'done', now: at(MON) }), { status: 403 });
    await assert.rejects(occ.mark({ taskId: task._id, userId: '999', date: MON, action: 'done', now: at(MON) }), { status: 403 });
  });
});
