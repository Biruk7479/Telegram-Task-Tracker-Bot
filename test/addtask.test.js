// The bot's /addtask conversation, driven step by step with fake storage.
require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const flow = require('../bot/addTaskFlow');

const ZEN = '111';
const LILY = '222';
const TODAY = '2026-12-22';

function fakeContext(areas = { lizen: ['Bible study', 'Applications'], zen: ['PMs'], li: [] }) {
  const ctx = {
    userId: ZEN,
    partnerId: LILY,
    partnerName: 'Lily',
    names: { zen: 'Zen', li: 'Lily' },
    today: () => TODAY,
    ownerFor: (ids) => (ids.length > 1 ? 'lizen' : ids[0] === ZEN ? 'zen' : 'li'),
    listAreas: async (owner) => (areas[owner] || []).map((area) => ({ owner, area })),
    added: [],
    addArea: async (owner, area) => { ctx.added.push([owner, area]); },
    created: [],
    createTask: async (t) => { ctx.created.push(t); return { _id: 'new', ...t }; },
  };
  return ctx;
}

// Runs a list of steps ({ text } or { button }) and returns the last result.
async function drive(ctx, steps) {
  let { state } = flow.start(ctx);
  let result;
  for (const step of steps) {
    assert.ok(state, `conversation ended before ${JSON.stringify(step)}`);
    result = await flow.next(state, step, ctx);
    state = result.state;
  }
  return result;
}

const buttonsOf = (result) => result.messages.flatMap((m) => (m.buttons || []).flat()).map((b) => b.data);
const textOf = (result) => result.messages.map((m) => m.text).join('\n');

test('a shared daily task in an existing category', async () => {
  const ctx = fakeContext();
  const confirm = await drive(ctx, [
    { text: 'Bible — 1 chapter' },
    { button: 'skip' },
    { button: 'who|both' },
    { button: 'mode|each' },
    { button: 'cat|0' },
    { button: 'kind|daily' },
    { text: '7:30' },
  ]);
  assert.match(textOf(confirm), /Create this task\?/);
  assert.match(textOf(confirm), /Bible study/);
  assert.match(textOf(confirm), /Every day at 07:30/);
  assert.deepEqual(buttonsOf(confirm), ['ok|yes', 'ok|no']);
  assert.equal(ctx.created.length, 0, 'nothing is saved before Create');

  const done = await flow.next(confirm.state, { button: 'ok|yes' }, ctx);
  assert.equal(done.state, null);
  assert.deepEqual(ctx.created, [{
    name: 'Bible — 1 chapter', description: '', type: 'daily', schedule: { time: '07:30' },
    assignedTo: [ZEN, LILY], mode: 'each', area: 'Bible study',
  }]);
  assert.deepEqual(ctx.added, [], 'an existing category is not added again');
  assert.match(textOf(done), /Task created/);
});

test('categories offered follow who does the task', async () => {
  const ctx = fakeContext();
  const mine = await drive(ctx, [{ text: 'Gym' }, { button: 'skip' }, { button: 'who|me' }]);
  assert.match(textOf(mine), /Zen's/);
  assert.ok(buttonsOf(mine).includes('cat|0'));
  assert.equal(mine.state.areas[0], 'PMs');

  const hers = await drive(ctx, [{ text: 'Gym' }, { button: 'skip' }, { button: 'who|partner' }]);
  assert.match(textOf(hers), /no Lily's categories yet/);
  assert.deepEqual(buttonsOf(hers), ['cat|new', 'cat|none']);
});

test('a new category is added only when the task is created', async () => {
  const ctx = fakeContext();
  const confirm = await drive(ctx, [
    { text: 'Call mum' },
    { text: 'Sunday catch-up' },
    { button: 'who|me' },
    { button: 'cat|new' },
    { text: '  Family   time ' },
    { button: 'kind|weekly' },
    { button: 'day|0' },
    { button: 'day|done' },
    { text: '6pm' },
  ]);
  assert.match(textOf(confirm), /Family time <i>\(new category\)<\/i>/);
  assert.deepEqual(ctx.added, []);
  await flow.next(confirm.state, { button: 'ok|yes' }, ctx);
  assert.deepEqual(ctx.added, [['zen', 'Family time']]);
  assert.equal(ctx.created[0].area, 'Family time');
  assert.deepEqual(ctx.created[0].schedule, { days: [0], time: '18:00' });
  assert.equal(ctx.created[0].description, 'Sunday catch-up');
  assert.deepEqual(ctx.created[0].assignedTo, [ZEN]);
});

test('typing an existing category name picks it instead of adding a copy', async () => {
  const ctx = fakeContext();
  const confirm = await drive(ctx, [
    { text: 'IELTS' }, { button: 'skip' }, { button: 'who|both' }, { button: 'mode|pooled' },
    { text: 'applications' }, { button: 'kind|flexible' },
  ]);
  assert.match(textOf(confirm), /Applications/);
  assert.doesNotMatch(textOf(confirm), /new category/);
  await flow.next(confirm.state, { button: 'ok|yes' }, ctx);
  assert.deepEqual(ctx.added, []);
  assert.equal(ctx.created[0].area, 'Applications');
  assert.equal(ctx.created[0].mode, 'pooled');
  assert.deepEqual(ctx.created[0].schedule, {});
});

test('weekday toggles redraw in place and Done needs at least one day', async () => {
  const ctx = fakeContext();
  let r = await drive(ctx, [{ text: 'Run' }, { button: 'skip' }, { button: 'who|me' }, { button: 'cat|none' }, { button: 'kind|weekly' }]);
  r = await flow.next(r.state, { button: 'day|done' }, ctx);
  assert.equal(r.notice, 'Pick at least one day first');
  assert.equal(r.state.step, 'days');
  r = await flow.next(r.state, { button: 'day|1' }, ctx);
  r = await flow.next(r.state, { button: 'day|5' }, ctx);
  r = await flow.next(r.state, { button: 'day|1' }, ctx);
  assert.match(r.update.text, /Chosen: <b>Fri<\/b>/);
  r = await flow.next(r.state, { text: 'mon, wed, fri' }, ctx);
  assert.equal(r.state.step, 'time');
  assert.deepEqual(r.state.data.schedule.days, [1, 3, 5]);
});

test('typing all seven days makes it a daily task', async () => {
  const ctx = fakeContext();
  const confirm = await drive(ctx, [
    { text: 'Water' }, { button: 'skip' }, { button: 'who|me' }, { button: 'cat|none' },
    { button: 'kind|weekly' }, { text: 'every day' }, { text: '08:00' },
  ]);
  await flow.next(confirm.state, { button: 'ok|yes' }, ctx);
  assert.equal(ctx.created[0].type, 'daily');
  assert.deepEqual(ctx.created[0].schedule, { time: '08:00' });
});

test('one-time tasks take today, tomorrow or a real future date', async () => {
  const ctx = fakeContext();
  const base = [{ text: 'Doctor' }, { button: 'skip' }, { button: 'who|me' }, { button: 'cat|none' }, { button: 'kind|one-time' }];
  let r = await drive(ctx, [...base, { button: 'date|tomorrow' }]);
  assert.equal(r.state.data.schedule.date, '2026-12-23');

  r = await drive(ctx, [...base, { text: '2026-02-31' }]);
  assert.match(textOf(r), /not a date I can use/);
  assert.equal(r.state.step, 'date');

  r = await drive(ctx, [...base, { text: '2026-12-01' }]);
  assert.match(textOf(r), /already passed/);

  r = await drive(ctx, [...base, { text: '25/12' }, { text: '10:00' }]);
  assert.match(textOf(r), /2026-12-25 at 10:00/);
});

test('bad answers ask again instead of guessing', async () => {
  const ctx = fakeContext();
  let r = await drive(ctx, [{ text: 'x'.repeat(101) }]);
  assert.match(textOf(r), /under 100/);
  assert.equal(r.state.step, 'name');

  r = await drive(ctx, [{ text: 'Read' }, { button: 'skip' }, { button: 'who|me' }, { button: 'cat|none' }, { button: 'kind|daily' }, { text: '25:00' }]);
  assert.match(textOf(r), /Use a time like/);
  assert.equal(r.state.step, 'time');

  // A stray button from an earlier question just repeats the current one.
  r = await flow.next(r.state, { button: 'who|both' }, ctx);
  assert.equal(r.state.step, 'time');
});

test('Cancel at the end saves nothing', async () => {
  const ctx = fakeContext();
  const confirm = await drive(ctx, [
    { text: 'Read' }, { button: 'skip' }, { button: 'who|me' }, { button: 'cat|new' }, { text: 'Books' },
    { button: 'kind|daily' }, { text: '21:00' },
  ]);
  const r = await flow.next(confirm.state, { button: 'ok|no' }, ctx);
  assert.equal(r.state, null);
  assert.deepEqual(ctx.created, []);
  assert.deepEqual(ctx.added, []);
});

test('names with HTML or Markdown characters are shown safely', async () => {
  const ctx = fakeContext();
  const confirm = await drive(ctx, [
    { text: 'read_book *fast* <now>' }, { button: 'skip' }, { button: 'who|me' }, { button: 'cat|none' }, { button: 'kind|flexible' },
  ]);
  assert.match(textOf(confirm), /read_book \*fast\* &lt;now&gt;/);
});

test('time, weekday and date parsing', () => {
  assert.equal(flow.parseClock('7'), '07:00');
  assert.equal(flow.parseClock('7:5'), null);
  assert.equal(flow.parseClock('730'), '07:30');
  assert.equal(flow.parseClock('7.30 pm'), '19:30');
  assert.equal(flow.parseClock('12am'), '00:00');
  assert.equal(flow.parseClock('12pm'), '12:00');
  assert.equal(flow.parseClock('13pm'), null);
  assert.deepEqual(flow.parseWeekdays('M,W,F'), [1, 3, 5]);
  assert.deepEqual(flow.parseWeekdays('tue and thu'), [2, 4]);
  assert.deepEqual(flow.parseWeekdays('weekends'), [0, 6]);
  assert.equal(flow.parseWeekdays('someday'), null);
  assert.equal(flow.parseDay('2027-01-05', TODAY), '2027-01-05');
  assert.equal(flow.parseDay('5/1/2027', TODAY), '2027-01-05');
  assert.equal(flow.parseDay('31/11', TODAY), null);
});
