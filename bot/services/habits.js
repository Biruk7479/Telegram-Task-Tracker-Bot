// Per-task history as a string with one letter per day, which is what the
// streak graphs (website, app, widget) draw and count from. No database access
// here, so all of it is unit-tested directly.
//
//   D done   P partly done (counter short of its target)   M not done
//   E excused   W not counted (the week was reset)   O still open   . not due
const { addDays, weekdayOf } = require('../utils/time');

const codeOf = (o) => {
  if (o.waived) return 'W';
  switch (o.status) {
    case 'done': return 'D';
    case 'pending': return 'O';
    case 'excused': return 'E';
    case 'missed':
    case 'ignored': return o.progress > 0 ? 'P' : 'M';
    default: return '.';
  }
};

// Two tasks with the same name on one day are one habit: the best result counts.
const RANK = '.WMEPOD';
const better = (a, b) => (RANK.indexOf(a) >= RANK.indexOf(b) ? a : b);

// rows: { date, status, progress, waived }, any order → { from, days } up to today.
const dayString = (rows, today) => {
  const byDate = {};
  for (const o of rows) byDate[o.date] = better(codeOf(o), byDate[o.date] || '.');
  const from = Object.keys(byDate).sort()[0] || today;
  let days = '';
  for (let d = from; d <= today; d = addDays(d, 1)) days += byDate[d] || '.';
  return { from, days };
};

// Days in a row it was done, counted over the days it was due: a miss ends the
// run; excused, uncounted, open and off days neither add to it nor end it.
const runs = (days, isDone = (c) => c === 'D', isBreak = (c) => c === 'M' || c === 'P') => {
  let streak = 0;
  let best = 0;
  for (const c of days) {
    if (isDone(c)) streak++;
    else if (isBreak(c)) streak = 0;
    best = Math.max(best, streak);
  }
  return { streak, best };
};

const statsOf = (from, days) => {
  const weekdays = Array.from({ length: 7 }, () => ({ done: 0, due: 0 })); // 0 = Sunday
  let done = 0;
  let due = 0;
  [...days].forEach((c, i) => {
    if (!'DMP'.includes(c)) return;
    const w = weekdays[weekdayOf(addDays(from, i))];
    due++;
    w.due++;
    if (c === 'D') { done++; w.done++; }
  });
  return { ...runs(days), done, due, rate: due ? Math.round((100 * done) / due) : null, weekdays };
};

// A whole day for one person, like GitHub's shades: 0 nothing done … 4 all of
// it, '.' nothing was due, 'W' the day was not counted and nothing was done.
const levelOf = (day) => {
  if (!day || !day.total) return '.';
  if (!day.done) return day.waived === day.total ? 'W' : '0';
  return String(Math.max(1, Math.floor((4 * day.done) / day.total)));
};

// Days in a row with at least one task done. Today only counts once something is.
const overallRuns = (levels) => {
  const closed = levels.endsWith('0') ? levels.slice(0, -1) : levels;
  return runs(closed, (c) => c >= '1' && c <= '4', (c) => c === '0');
};

const habitKey = (name) => String(name || '').trim().replace(/\s+/g, ' ').toLowerCase();

module.exports = { codeOf, better, dayString, runs, statsOf, levelOf, overallRuns, habitKey };
