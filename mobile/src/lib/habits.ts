// Streaks and graphs in the app. The server sends each task's history as one
// letter per day (bot/services/habits.js); today's letter is replaced here
// with what is on screen, so a tick changes the streak and graph at once.
//
//   D done   P partly   M missed   E excused   W not counted   O open   . not due
import { addDays, daysBetween, weekIndex } from './dates';
import type { Board, HabitPerson, HabitReport, Occurrence, OverallPerson } from './types';

const RANK = '.WMEPOD';
const better = (a: string, b: string) => (RANK.indexOf(a) >= RANK.indexOf(b) ? a : b);

const codeOf = (o: Occurrence) => {
  switch (o.status) {
    case 'done': return 'D';
    case 'pending': return 'O';
    case 'excused': return 'E';
    case 'missed':
    case 'ignored': return o.progress > 0 ? 'P' : 'M';
    default: return '.';
  }
};

const runs = (days: string, isDone: (c: string) => boolean, isBreak: (c: string) => boolean) => {
  let streak = 0;
  let best = 0;
  for (const c of days) {
    if (isDone(c)) streak++;
    else if (isBreak(c)) streak = 0;
    if (streak > best) best = streak;
  }
  return { streak, best };
};
const habitRuns = (days: string) => runs(days, (c) => c === 'D', (c) => c === 'M' || c === 'P');
const overallRuns = (levels: string) =>
  runs(levels.endsWith('0') ? levels.slice(0, -1) : levels, (c) => c >= '1' && c <= '4', (c) => c === '0');

// Puts letters on given days, adding "not due" days if the saved history is
// from an earlier day (the phone was offline overnight).
const withLetters = (from: string, days: string, today: string, letters: Record<string, string>) => {
  const missing = daysBetween(from, today) + 1 - days.length;
  const all = (days + '.'.repeat(Math.max(0, missing))).split('');
  for (const [date, letter] of Object.entries(letters)) {
    const i = daysBetween(from, date);
    if (i >= 0 && i < all.length) all[i] = letter;
  }
  return all.join('');
};

/** Times done and due; `weekdays` starts on Monday (the server's starts on Sunday). */
export const countsOf = (from: string, days: string) => {
  const weekdays = Array.from({ length: 7 }, () => ({ done: 0, due: 0 })); // 0 = Monday
  const first = weekIndex(from);
  let done = 0;
  let due = 0;
  for (let i = 0; i < days.length; i++) {
    const c = days[i];
    if (c !== 'D' && c !== 'M' && c !== 'P') continue;
    const w = weekdays[(first + i) % 7];
    due++;
    w.due++;
    if (c === 'D') { done++; w.done++; }
  }
  return { done, due, rate: due ? Math.round((100 * done) / due) : null, weekdays };
};

const levelOf = (done: number, total: number) =>
  (!total ? '.' : !done ? '0' : String(Math.max(1, Math.floor((4 * done) / total))));

/** The report with what the board shows right now drawn into it. */
export function liveHabits(report: HabitReport, board: Board | null): HabitReport {
  if (!board || board.today < report.today) return report;
  const today = board.today;
  const rows = new Map<string, Occurrence[]>();
  for (const m of board.members) {
    for (const o of [...m.yesterdayPending, ...m.items]) {
      const key = `${o.taskId}|${m.userId}`;
      rows.set(key, [...(rows.get(key) ?? []), o]);
    }
  }
  return {
    today,
    members: report.members.map((m): OverallPerson => {
      const now = board.members.find((x) => x.userId === m.userId);
      if (!now) return m;
      const days = withLetters(m.from, m.days, today, { [today]: levelOf(now.done, now.total) });
      return { ...m, days, ...overallRuns(days) };
    }),
    habits: report.habits.map((h) => {
      const people: Record<string, HabitPerson> = {};
      for (const [userId, person] of Object.entries(h.people)) {
        const letters: Record<string, string> = {};
        for (const taskId of h.taskIds) {
          for (const o of rows.get(`${taskId}|${userId}`) ?? []) letters[o.date] = better(codeOf(o), letters[o.date] ?? '.');
        }
        const days = withLetters(person.from, person.days, today, letters);
        people[userId] = { ...person, days, ...habitRuns(days), ...countsOf(person.from, days) };
      }
      return { ...h, people };
    }),
  };
}

export const graphStart = (today: string, weeks: number) => addDays(today, -weekIndex(today) - 7 * (weeks - 1));

/** One letter per day from the Monday `weeks` weeks back up to today; '' before the task existed. */
export function graphLetters(from: string, days: string, today: string, weeks: number): string[] {
  const start = graphStart(today, weeks);
  const offset = daysBetween(from, start);
  return Array.from({ length: daysBetween(start, today) + 1 }, (_, i) => days[offset + i] ?? '');
}

export const LETTER_TEXT: Record<string, string> = {
  D: 'Done', P: 'Partly done', M: 'Missed', E: 'Excused', W: 'Not counted', O: 'Still open', '.': 'Not due', '': 'Not started yet',
};

/** Same-named repeating tasks are one habit; the server uses this same key. */
export const habitKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();
