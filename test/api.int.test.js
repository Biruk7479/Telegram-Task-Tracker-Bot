// API tests against a real MongoDB; skipped unless TEST_MONGODB_URI is set.
const { ZEN, LILY } = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const skip = !process.env.TEST_MONGODB_URI && 'TEST_MONGODB_URI not set';

test('api', { skip }, async (t) => {
  process.env.MONGODB_URI = process.env.TEST_MONGODB_URI.replace(/\/[^/]*$/, '/duo_api_test');
  const models = require('../bot/database/models');
  const app = require('../bot/api/server'); // connects and creates both members on load
  const server = app.listen(0);
  t.after(async () => { server.close(); await mongoose.disconnect(); });
  const base = `http://127.0.0.1:${server.address().port}`;

  while (mongoose.connection.readyState !== 1) await new Promise((r) => setTimeout(r, 50));
  const otherModels = Object.values(models).filter((m) => m !== models.User);
  await Promise.all(otherModels.map((m) => m.deleteMany({})));
  await Promise.all(Object.values(models).map((m) => m.syncIndexes()));
  await models.User.deleteMany({ telegramId: { $nin: [ZEN, LILY] } });
  for (const [telegramId, username] of [[ZEN, 'Zen'], [LILY, 'Lily']]) {
    await models.User.updateOne({ telegramId }, { $set: { username, level: 1, weeklyXp: 100 } }, { upsert: true });
  }

  const call = async (method, path, body, token) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
      body: body && JSON.stringify(body),
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  };

  // Reads need a login too; this one is reused so the limiter isn't hit.
  const { signToken } = require('../bot/api/auth');
  const get = (path) => call('GET', path, null, signToken(ZEN));

  await t.test('nothing can be read without a login', async () => {
    const paths = ['/api/board', '/api/tasks', '/api/tasks/', '/API/Tasks', '/api/tasks/abc', '/api/users', `/api/users/${ZEN}`, '/api/day', '/api/range',
      '/api/week', '/api/dares', '/api/goals', '/api/structure', `/api/calendar/${ZEN}`, '/api/history', '/api/habits', '/api/completions',
      '/api/stats/summary', '/api/auth/me', '/api/auth/google/url', '/api//board', '/api/health/../board', '/api/not-there'];
    for (const path of paths) {
      const res = await call('GET', path);
      assert.ok([401, 404].includes(res.status), `${path}: ${res.status}`);
      if (res.status === 404) assert.equal(res.body, null, path);
      assert.equal((await call('GET', path, null, 'forged.token')).status, res.status, path);
    }
    assert.equal((await call('GET', '/api/board')).status, 401);
    assert.equal((await call('GET', '/api/health')).status, 200);
    assert.equal((await get('/api/board')).status, 200);
  });

  const login = async (password) => (await call('POST', '/api/auth/login', { password })).body;
  // The login limiter allows 10 tries per 15 minutes; later tests reuse a token.
  const tokens = {};
  const loginOnce = async (password) => (tokens[password] ??= await login(password));

  await t.test('login gives each member their own token', async () => {
    assert.equal((await call('POST', '/api/auth/login', { password: 'nope' })).status, 401);
    const zen = await login('zen-pass');
    assert.equal(zen.user.telegramId, ZEN);
    assert.equal((await call('GET', '/api/auth/me', null, zen.token)).body.name, 'Zen');
  });

  let taskId;
  await t.test('writes require a token', async () => {
    // startDate pins it to today regardless of what time the test runs.
    const startDate = require('../bot/utils/time').todayKey();
    const task = { name: 'Job applications', type: 'daily', schedule: { time: '20:00' }, assignedTo: [ZEN, LILY], target: 2, unit: 'apps', startDate };
    assert.equal((await call('POST', '/api/tasks', task)).status, 401);
    assert.equal((await call('POST', '/api/tasks', task, 'forged.token')).status, 401);

    const { token } = await loginOnce('zen-pass');
    const created = await call('POST', '/api/tasks', task, token);
    assert.equal(created.status, 201);
    assert.equal(created.body.createdBy, ZEN, 'creator comes from the token, not the body');
    assert.equal(created.body.target, 2);
    taskId = created.body._id;
    assert.equal((await get('/api/tasks')).body.length, 1);
  });

  await t.test('rejects invalid input', async () => {
    const { token } = await loginOnce('zen-pass');
    assert.equal((await call('POST', '/api/tasks', { name: 'x', type: 'weekly', schedule: { time: '9:00' } }, token)).status, 400);
    assert.equal((await call('POST', '/api/tasks', { name: 'x', type: 'daily', assignedTo: ['999'] }, token)).status, 400);
    assert.equal((await call('POST', '/api/occurrences/mark', { taskId, action: 'explode' }, token)).status, 400);
  });

  await t.test('you can only mark your own tasks', async () => {
    const { token } = await loginOnce('lily-pass');
    const res = await call('POST', `/api/tasks/${taskId}/complete`, { userId: ZEN, completed: true }, token);
    assert.equal(res.status, 403);
  });

  await t.test('counter progress shows up on the board for both members', async () => {
    const { token } = await loginOnce('lily-pass');
    const res = await call('POST', '/api/occurrences/mark', { taskId, action: 'progress' }, token);
    assert.equal(res.status, 200);
    assert.equal(res.body.occurrence.progress, 1);
    assert.equal(res.body.occurrence.status, 'pending');

    const board = (await get('/api/board')).body;
    assert.equal(board.members.length, 2);
    const lily = board.members.find((m) => m.userId === LILY);
    assert.equal(lily.items[0].progress, 1);
    assert.equal(lily.weeklyXp, 100, 'nothing lost while the day is open');
    assert.equal(lily.score.atStake, 10, 'a started counter would cost 10 if the day closed now');
    assert.equal(lily.excusesLeft, 2);
    assert.ok(Array.isArray(board.feed) && Array.isArray(board.goals) && Array.isArray(board.deadlines));
    assert.equal(board.weekDays.length, 7);
    const todayRow = board.weekDays.find((d) => d.date === board.today);
    assert.equal(todayRow.members[LILY].state, 'open');
    assert.equal(todayRow.members[LILY].total, 1);
  });

  await t.test('goals take contributions from either member', async () => {
    const goal = await models.Goal.create({ name: 'Savings (combined)', target: 50000, unit: 'ETB' });
    const zen = await loginOnce('zen-pass');
    const lily = await loginOnce('lily-pass');
    await call('POST', `/api/goals/${goal._id}/contribute`, { amount: 1500 }, zen.token);
    const res = await call('POST', `/api/goals/${goal._id}/contribute`, { amount: 500, note: 'tips' }, lily.token);
    assert.equal(res.body.current, 2000);
    assert.equal(res.body.byMember[ZEN], 1500);
    assert.equal(res.body.percent, 4);
  });

  await t.test('range summarizes days for both members', async () => {
    const today = require('../bot/utils/time').todayKey();
    const res = await get(`/api/range?from=${today}&to=${today}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.days[0].members[ZEN].total, 1);
    assert.equal((await get('/api/range?from=2026-01-01&to=2026-06-01')).status, 400);
  });

  await t.test('the plan can be replaced as a whole, by a member only', async () => {
    const plan = [
      { owner: 'li', area: 'FloLabs', items: ['IoT', 'Humanoid'] },
      { owner: 'lizen', area: 'Bible study', items: ['1 chapter a day', 'Church (every Sunday)'] },
      { owner: 'zen', area: 'PMS', items: [] },
    ];
    assert.equal((await call('PUT', '/api/structure', plan)).status, 401);
    const { token } = await loginOnce('lily-pass');
    assert.equal((await call('PUT', '/api/structure', [{ owner: 'nobody', area: 'x' }], token)).status, 400);
    assert.equal((await call('PUT', '/api/structure', [{ owner: 'li', area: '' }], token)).status, 400);
    assert.equal((await call('PUT', '/api/structure', [], token)).status, 400);

    const put = await call('PUT', '/api/structure', plan, token);
    assert.equal(put.status, 200);
    assert.equal(put.body.length, 3);
    const got = (await get('/api/structure')).body;
    assert.deepEqual(got.map((a) => [a.owner, a.area, a.items]), [
      ['li', 'FloLabs', ['IoT', 'Humanoid']],
      ['lizen', 'Bible study', ['1 chapter a day', 'Church (every Sunday)']],
      ['zen', 'PMS', []],
    ]);

    // Sending it again replaces rather than piles up.
    await call('PUT', '/api/structure', plan.slice(0, 1), token);
    assert.equal((await get('/api/structure')).body.length, 1);
  });

  await t.test('categories: add one, no duplicates, and tasks can name new ones', async () => {
    assert.equal((await call('POST', '/api/structure/areas', { owner: 'zen', area: 'Gheero' })).status, 401);
    const { token } = await loginOnce('zen-pass');
    const first = await call('POST', '/api/structure/areas', { owner: 'zen', area: '  Gheero ' }, token);
    assert.equal(first.status, 201);
    assert.equal(first.body.area, 'Gheero');
    const again = await call('POST', '/api/structure/areas', { owner: 'ZEN', area: 'gheero' }, token);
    assert.equal(again.status, 200, 'same name in another case is the same category');
    assert.equal(again.body._id, first.body._id);
    assert.equal((await call('POST', '/api/structure/areas', { owner: 'nobody', area: 'x' }, token)).status, 400);
    assert.equal((await call('POST', '/api/structure/areas', { owner: 'li', area: '   ' }, token)).status, 400);
    assert.equal((await call('POST', '/api/structure/areas', { owner: 'li', area: 'x'.repeat(41) }, token)).status, 400);

    // A task for Lily alone with a category nobody made yet adds it to her list.
    const startDate = require('../bot/utils/time').todayKey();
    const made = await call('POST', '/api/tasks', { name: 'Gym', type: 'weekly', schedule: { time: '7:00', days: [1, 3] }, assignedTo: [LILY], area: 'Fitness', startDate }, token);
    assert.equal(made.status, 201);
    assert.equal(made.body.area, 'Fitness');
    // Editing it to a shared task with another new category adds that one as shared.
    const edited = await call('PUT', `/api/tasks/${made.body._id}`, { assignedTo: [ZEN, LILY], area: 'Health' }, token);
    assert.equal(edited.status, 200);
    const areas = (await get('/api/structure')).body.map((a) => `${a.owner}:${a.area}`);
    assert.ok(areas.includes('zen:Gheero'));
    assert.ok(areas.includes('li:Fitness'));
    assert.ok(areas.includes('lizen:Health'));
    assert.equal(areas.filter((a) => a === 'zen:Gheero').length, 1);
    await call('DELETE', `/api/tasks/${made.body._id}`, null, token);
  });

  await t.test('tasks that could never be scheduled are refused', async () => {
    const { token } = await loginOnce('zen-pass');
    const bad = [
      { name: '   ', type: 'daily', schedule: { time: '9:00' } },
      { name: 'x', type: 'weekly', schedule: { time: '9:00', days: [] } },
      { name: 'x', type: 'daily', schedule: { time: '24:00' } },
      { name: 'x', type: 'one-time', schedule: { time: '9:00', date: '2026-02-31' } },
      { name: 'x', type: 'one-time', schedule: { time: '9:00' } },
    ];
    for (const body of bad) assert.equal((await call('POST', '/api/tasks', body, token)).status, 400, JSON.stringify(body));
    const once = await call('POST', '/api/tasks', { name: 'Visa', type: 'one-time', schedule: { time: '9:00', date: '2027-01-10' } }, token);
    assert.equal(once.status, 201);
    // Editing keeps working with the stored date (a Date object on the server).
    assert.equal((await call('PUT', `/api/tasks/${once.body._id}`, { schedule: { time: '10:00' } }, token)).status, 200);
    await call('DELETE', `/api/tasks/${once.body._id}`, null, token);
  });

  await t.test('history and habits answer for the calendars and graphs', async () => {
    const { todayKey, addDays } = require('../bot/utils/time');
    const today = todayKey();
    const r = await get(`/api/history?from=${addDays(today, -3)}&to=${addDays(today, 3)}`);
    assert.equal(r.status, 200);
    assert.equal(r.body.days.length, 7);
    for (const d of r.body.days) {
      for (const m of Object.values(d.members)) {
        assert.equal(m.total, m.items.filter((i) => i.status !== 'excused').length, 'the count and the list agree');
        assert.equal(m.done, m.items.filter((i) => i.status === 'done').length);
      }
    }
    assert.equal((await get('/api/history?from=2026-01-01&to=2026-12-31')).status, 400);
    assert.equal((await get('/api/history?from=x&to=y')).status, 400);
    const h = await get('/api/habits');
    assert.equal(h.status, 200);
    assert.equal(h.body.today, today);
    const [y, m] = today.split('-').map(Number);
    const old = await get(`/api/calendar/${ZEN}?year=${y}&month=${m}`);
    assert.equal(old.status, 200);
    assert.equal(old.body[0].date.slice(8), '01');
  });

  await t.test('repeating tasks can run between two dates', async () => {
    const { token } = await loginOnce('zen-pass');
    const { todayKey, addDays } = require('../bot/utils/time');
    const today = todayKey();
    const daily = { name: 'x', type: 'daily', schedule: { time: '9:00' } };
    for (const extra of [
      { startDate: today, endDate: addDays(today, -1) }, // ends before it starts
      { endDate: addDays(today, -1) },                   // already over
      { endDate: '2027-02-31' },
    ]) assert.equal((await call('POST', '/api/tasks', { ...daily, ...extra }, token)).status, 400, JSON.stringify(extra));
    const once = { name: 'x', type: 'one-time', schedule: { time: '9:00', date: '2027-01-10' }, endDate: '2027-01-12' };
    assert.equal((await call('POST', '/api/tasks', once, token)).status, 400, 'only repeating tasks end');

    const made = await call('POST', '/api/tasks', { ...daily, name: 'IELTS week', startDate: today, endDate: addDays(today, 6) }, token);
    assert.equal(made.status, 201);
    assert.equal(made.body.endDate, addDays(today, 6));
    const id = made.body._id;
    assert.equal((await call('PUT', `/api/tasks/${id}`, { endDate: addDays(today, -3) }, token)).status, 400);
    const cleared = await call('PUT', `/api/tasks/${id}`, { endDate: '' }, token);
    assert.equal(cleared.status, 200);
    assert.equal(cleared.body.endDate, undefined, 'an empty end date means it repeats for good');
    await call('DELETE', `/api/tasks/${id}`, null, token);
  });

  await t.test('the bot form saves a real task with its new category', async () => {
    const flow = require('../bot/addTaskFlow');
    const structure = require('../bot/services/structureService');
    const { createTask } = require('../bot/services/taskService');
    const { todayKey } = require('../bot/utils/time');
    const ctx = {
      userId: ZEN, partnerId: LILY, partnerName: 'Lily', names: { zen: 'Zen', li: 'Lily' },
      today: todayKey, ownerFor: structure.ownerForAssignees, listAreas: structure.listAreas, addArea: structure.addArea,
      createTask: (x) => createTask(x.name, x.description, x.type, x.schedule, ZEN, 10, x.assignedTo, { mode: x.mode, area: x.area }),
    };
    let { state } = flow.start(ctx);
    let r;
    for (const step of [
      { text: 'Bot-made task' }, { button: 'skip' }, { button: 'who|both' }, { button: 'mode|pooled' },
      { button: 'cat|new' }, { text: 'Weekend plans' }, { button: 'kind|daily' }, { text: '23:59' }, { button: 'ok|yes' },
    ]) {
      r = await flow.next(state, step, ctx);
      state = r.state;
    }
    assert.equal(state, null);
    const task = await models.Task.findById(r.created._id).lean();
    assert.equal(task.area, 'Weekend plans');
    assert.equal(task.mode, 'pooled');
    assert.deepEqual(task.assignedTo, [ZEN, LILY]);
    assert.equal(task.schedule.time, '23:59');
    assert.ok(await models.Structure.findOne({ owner: 'lizen', area: 'Weekend plans' }));
    // It is on today's list for both of you straight away.
    const today = (await get('/api/board')).body;
    for (const m of today.members) assert.ok(m.items.some((o) => o.taskName === 'Bot-made task'), m.name);
    await models.Task.updateOne({ _id: task._id }, { active: false });
  });

  await t.test('calendar keeps the shape the website reads, plus status', async () => {
    const [year, month] = require('../bot/utils/time').todayKey().split('-').map(Number);
    const res = await get(`/api/calendar/${LILY}?year=${year}&month=${month}`);
    assert.equal(res.status, 200);
    const day = res.body.find((d) => d.scheduledTasks.length);
    assert.ok(day, 'today has the task');
    assert.ok('completed' in day.scheduledTasks[0] && 'status' in day.scheduledTasks[0]);
  });

  await t.test('dares: starter samples once, members can add, edit, remove and settle owed ones', async () => {
    const first = (await get('/api/dares')).body;
    assert.ok(first.dares.length >= 10, 'starts with the sample dares');
    assert.deepEqual(first.owed, []);

    assert.equal((await call('POST', '/api/dares', { text: 'Sing in the rain' })).status, 401, 'writing needs a login');
    const { token } = await loginOnce('lily-pass');
    assert.equal((await call('POST', '/api/dares', { text: '   ' }, token)).status, 400);
    const added = await call('POST', '/api/dares', { text: '  Sing   in the rain ' }, token);
    assert.equal(added.status, 201);
    assert.equal(added.body.text, 'Sing in the rain');
    assert.equal(added.body.addedByName, 'Lily');

    const edited = await call('PUT', `/api/dares/${added.body._id}`, { text: 'Sing in the rain for 1 min' }, token);
    assert.equal(edited.body.text, 'Sing in the rain for 1 min');
    assert.equal((await call('DELETE', `/api/dares/${added.body._id}`, null, token)).status, 200);
    assert.equal((await call('DELETE', `/api/dares/${added.body._id}`, null, token)).status, 404);

    // Removing every dare does not bring the samples back.
    for (const d of (await get('/api/dares')).body.dares) await call('DELETE', `/api/dares/${d._id}`, null, token);
    assert.equal((await get('/api/dares')).body.dares.length, 0);

    // An owed dare can be marked done once.
    await models.User.updateOne({ telegramId: ZEN }, { $set: { pendingRewards: ['Cook dinner'] } });
    const { owed } = (await get('/api/dares')).body;
    assert.deepEqual(owed.map((o) => [o.name, o.dare, o.index]), [['Zen', 'Cook dinner', 0]]);
    const done = await call('POST', '/api/dares/owed/done', { userId: ZEN, index: 0, dare: 'Cook dinner' }, token);
    assert.equal(done.status, 200);
    assert.deepEqual(done.body.owed, []);
    assert.equal((await call('POST', '/api/dares/owed/done', { userId: ZEN, index: 0, dare: 'Cook dinner' }, token)).status, 409);
  });

  await t.test('week view lists each missed task with what it cost', async () => {
    const res = await get('/api/week');
    assert.equal(res.status, 200);
    for (const m of res.body.members) {
      assert.equal(typeof m.score.points, 'number');
      for (const p of m.penalties) assert.equal(typeof p.cost, 'number');
    }
  });
});
