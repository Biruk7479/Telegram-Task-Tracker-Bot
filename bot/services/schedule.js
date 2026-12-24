// Pure rules: which days a task falls on, what a status costs, how streaks
// count. No database access here, so all of it is unit-tested directly.
const config = require('../config');
const { toDateKey, localParts, weekdayOf, normalizeTime } = require('../utils/time');

const RECURRING = ['daily', 'weekly', 'custom'];

const assigneesOf = (task) => {
  const ids = task.assignedTo && task.assignedTo.length > 0 ? task.assignedTo : [task.createdBy];
  return ids.map(String).filter(config.isMember);
};

const startKeyOf = (task) => task.startDate || (task.createdAt ? toDateKey(task.createdAt) : null);

// Whether the task produces an occurrence on dateKey. Flexible tasks never do
// (they are only recorded when someone marks them). A repeating task runs from
// its start day to its endDate (inclusive) when it has one, else for good.
const isScheduledOn = (task, dateKey) => {
  if (task.type === 'flexible') return false;

  if (task.type === 'one-time') {
    return !!task.schedule?.date && toDateKey(task.schedule.date) === dateKey;
  }

  if (!RECURRING.includes(task.type)) return false;

  const start = startKeyOf(task);
  if (start && dateKey < start) return false;
  if (task.endDate && dateKey > task.endDate) return false;

  // A recurring task created after its time on its first day starts tomorrow,
  // so nobody is penalized for a reminder that fired before the task existed.
  if (start && dateKey === start && !task.startDate && task.schedule?.time && task.createdAt) {
    if (localParts(new Date(task.createdAt)).time > normalizeTime(task.schedule.time)) return false;
  }

  if (task.type === 'daily') return true;
  return Array.isArray(task.schedule?.days) && task.schedule.days.includes(weekdayOf(dateKey));
};

const penaltyFor = (status) => config.rules.penalty[status] || 0;

// What an unresolved occurrence becomes when its day closes.
const closedStatus = (occ) => (occ.progress > 0 ? 'missed' : 'ignored');

// occurrences: one task's history for one person, any order.
// Counts consecutive done days back from the latest resolved one.
// Open (pending) days are skipped; excused and void days neither add nor break.
const streakFrom = (occurrences) => {
  const sorted = [...occurrences].sort((a, b) => (a.date < b.date ? 1 : -1));
  let streak = 0;
  for (const o of sorted) {
    if (o.status === 'pending' || o.status === 'excused' || o.status === 'void') continue;
    if (o.status === 'done') streak++;
    else break;
  }
  return streak;
};

const round1 = (n) => Math.round(n * 10) / 10;

// What one task costs. A whole day is worth rules.penalty.ignored (15) points
// to each person, split evenly over that person's tasks that day (excused
// ones included, void ones not). A task never answered when its day closes
// costs its full share; a "No", or a counter short of its target, costs
// rules.penalty.missed / ignored (2/3) of it. So skipping 2 of 5 tasks costs
// more than 2 of 7, and ignoring a whole day costs everyone the same 15.
// dayCount: how many of this person's tasks that day count (see tasksPerDay).
const costOf = (status, dayCount) => (dayCount ? penaltyFor(status) / dayCount : 0);

// date -> number of tasks that share that day's points, for one person's rows.
const tasksPerDay = (occurrences) => {
  const counts = {};
  for (const o of occurrences) if (o.status !== 'void') counts[o.date] = (counts[o.date] || 0) + 1;
  return counts;
};

// The weekly score. Both start the week on rules.startXp (100) and lose
// points for what they don't do (see costOf). Done and excused tasks cost
// nothing. There is no floor, so there is always a lower score at the end of
// the week. Also reported: atStake (what today's open tasks would cost if
// left as they are when the day closes) and percent, the share of tasks due
// so far that were finished. Points are kept to one decimal.
// occurrences: one person's rows for one week, any order.
const scoreFrom = (occurrences, today) => {
  const perDay = tasksPerDay(occurrences);
  let due = 0;
  let credit = 0;
  let lost = 0;
  let atStake = 0;
  const counts = { done: 0, missed: 0, ignored: 0, excused: 0, pending: 0 };
  for (const o of occurrences) {
    if (o.status === 'void') continue;
    if (o.status === 'excused') { counts.excused++; continue; }
    if (o.status === 'missed' || o.status === 'ignored') lost += costOf(o.status, perDay[o.date]);
    if (o.date > today && o.status !== 'done') continue;
    due++;
    if (counts[o.status] !== undefined) counts[o.status]++;
    const target = o.target || 1;
    if (o.status === 'done') credit += 1;
    else if (target > 1 && o.progress > 0) credit += Math.min(o.progress / target, 0.99);
    if (o.status === 'pending') atStake += costOf(closedStatus(o), perDay[o.date]);
  }
  const percent = due ? Math.round((100 * credit) / due) : 0;
  const start = config.rules.startXp;
  return { points: round1(start - lost), start, lost: round1(lost), atStake: round1(atStake), percent, due, ...counts };
};

// Applies an action to an occurrence's state and returns the new state.
// action: done | missed | excused | undo | progress (amount may be negative)
const nextState = (occ, action, amount = 1) => {
  const target = occ.target || 1;
  let { progress = 0 } = occ;
  let status;

  switch (action) {
    case 'done':
      progress = Math.max(progress, target);
      status = 'done';
      break;
    case 'missed':
      status = 'missed';
      break;
    case 'excused':
      status = 'excused';
      break;
    case 'undo':
      progress = 0;
      status = 'pending';
      break;
    case 'progress':
      progress = Math.max(0, progress + Number(amount || 0));
      status = progress >= target ? 'done' : 'pending';
      break;
    default:
      throw new Error(`Unknown action: ${action}`);
  }

  return { status, progress, penalty: penaltyFor(status) };
};

module.exports = {
  RECURRING,
  assigneesOf,
  startKeyOf,
  isScheduledOn,
  penaltyFor,
  costOf,
  tasksPerDay,
  round1,
  closedStatus,
  streakFrom,
  scoreFrom,
  nextState,
};
