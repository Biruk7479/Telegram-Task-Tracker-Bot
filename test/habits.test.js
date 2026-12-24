require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const h = require('../bot/services/habits');

const row = (date, status, over = {}) => ({ date, status, progress: 0, ...over });

test('a task becomes one letter per day, from its first tracked day to today', () => {
  const rows = [
    row('2026-12-23', 'missed', { progress: 1 }), row('2026-12-21', 'done'), row('2026-12-24', 'pending'),
    row('2026-12-20', 'ignored', { waived: true }), row('2026-12-25', 'excused'),
  ];
  assert.deepEqual(h.dayString(rows, '2026-12-25'), { from: '2026-12-20', days: 'WD.POE' });
  assert.deepEqual(h.dayString([], '2026-12-25'), { from: '2026-12-25', days: '.' });
});

test('two tasks with the same name on one day count once, with the better result', () => {
  assert.equal(h.dayString([row('2026-12-24', 'ignored'), row('2026-12-24', 'done')], '2026-12-24').days, 'D');
  assert.equal(h.dayString([row('2026-12-24', 'pending'), row('2026-12-24', 'missed')], '2026-12-24').days, 'O');
  assert.equal(h.habitKey('  IELTS   Practice '), 'ielts practice');
});

test('a streak counts due days: only a miss ends it', () => {
  assert.deepEqual(h.runs('DD.DEDWDO'), { streak: 5, best: 5 });
  assert.deepEqual(h.runs('DDDMDD'), { streak: 2, best: 3 });
  assert.deepEqual(h.runs('DDP'), { streak: 0, best: 2 });
  assert.deepEqual(h.runs(''), { streak: 0, best: 0 });
});

test('stats leave out open, excused, uncounted and off days', () => {
  const s = h.statsOf('2026-12-21', 'DMOEW.D'); // Monday ... Sunday
  assert.equal(s.done, 2);
  assert.equal(s.due, 3);
  assert.equal(s.rate, 67);
  assert.deepEqual(s.weekdays[0], { done: 1, due: 1 });
  assert.deepEqual(s.weekdays[2], { done: 0, due: 1 });
  assert.equal(h.statsOf('2026-12-21', 'O').rate, null);
});

test('day shades go from 0 to 4, and only a finished day is a 4', () => {
  assert.equal(h.levelOf({ total: 8, done: 0, waived: 0 }), '0');
  assert.equal(h.levelOf({ total: 8, done: 1, waived: 0 }), '1');
  assert.equal(h.levelOf({ total: 8, done: 7, waived: 0 }), '3');
  assert.equal(h.levelOf({ total: 8, done: 8, waived: 0 }), '4');
  assert.equal(h.levelOf({ total: 7, done: 0, waived: 7 }), 'W');
  assert.equal(h.levelOf({ total: 8, done: 5, waived: 3 }), '2');
  assert.equal(h.levelOf({ total: 0, done: 0, waived: 0 }), '.');
});

test('the overall streak is not broken by a today that has only started', () => {
  assert.deepEqual(h.overallRuns('0123W.40'), { streak: 4, best: 4 });
  assert.deepEqual(h.overallRuns('440'.concat('1')), { streak: 1, best: 2 });
});
