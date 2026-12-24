// Shapes returned by the task tracker API (bot/api/server.js).

export type Status = 'pending' | 'done' | 'missed' | 'ignored' | 'excused' | 'void';
export type Action = 'done' | 'missed' | 'excused' | 'undo' | 'progress';
export type DayState = 'none' | 'future' | 'open' | 'perfect' | 'partial' | 'miss' | 'bad';
export type Owner = 'li' | 'zen' | 'lizen';

export interface User {
  telegramId: string;
  name: string;
}

export interface Occurrence {
  _id: string;
  taskId: string;
  userId: string;
  date: string;
  status: Status;
  progress: number;
  target: number;
  unit: string;
  penalty: number;
  taskName: string;
  time?: string;
  mode: 'each' | 'pooled';
  area: string;
  resolvedBy?: string;
  resolvedAt?: string;
}

// The weekly score: both start on `start` (100) points. Each day is worth 15,
// split over that person's tasks that day: a task never answered costs its
// full share, a No (or a counter short of its target) 2/3 of it. `atStake`
// is what today's open tasks would cost if the day closed now.
export interface Score {
  points: number;
  start: number;
  lost: number;
  atStake: number;
  /** Share of the tasks due so far that were done. */
  percent: number;
  due: number;
  done: number;
  missed: number;
  ignored: number;
  excused: number;
  pending: number;
}

export interface Member {
  userId: string;
  name: string;
  done: number;
  total: number;
  items: Occurrence[];
  level: number;
  /** This week's points: 100 minus penalties (can go below 0). */
  weeklyXp: number;
  score?: Score;
  excusesLeft: number;
  pendingRewards: string[];
  topStreak: { taskId: string; days: number } | null;
  yesterdayPending: Occurrence[];
}

export interface Goal {
  _id: string;
  name: string;
  target: number;
  unit: string;
  current: number;
  percent: number;
  byMember: Record<string, number>;
}

export interface Deadline {
  taskId: string;
  name: string;
  date: string;
  time?: string;
  daysLeft: number;
  assignedTo: string[];
}

export interface DaySummary {
  date: string;
  members: Record<string, { state: DayState; done: number; total: number; failed: number; pending: number; penalty: number }>;
}

export interface FeedItem extends Occurrence {
  name: string;
}

export interface WeekResult {
  weekKey: string;
  winner?: string;
  loser?: string;
  isTie: boolean;
  reward?: string;
  scores: { userId: string; name: string; xp: number }[];
}

export interface Rules {
  maxScore?: number;
  startXp: number;
  penalty: { missed: number; ignored: number };
  excusesPerWeek: number;
  closeHour: number;
}

export interface Board {
  today: string;
  now: string;
  weekKey: string;
  daysLeftInWeek: number;
  rules: Rules;
  members: Member[];
  sharedStreak: number;
  goals: Goal[];
  deadlines: Deadline[];
  feed: FeedItem[];
  lastWeek: WeekResult | null;
  weekDays: DaySummary[];
}

export interface Task {
  _id: string;
  name: string;
  description: string;
  type: 'daily' | 'weekly' | 'custom' | 'one-time' | 'flexible';
  schedule: { time?: string; days?: number[]; date?: string };
  assignedTo: string[];
  target: number;
  unit: string;
  mode: 'each' | 'pooled';
  area: string;
  item: string;
}

export interface StructureArea {
  owner: Owner;
  area: string;
  items: string[];
}

// A dare the week's lower score may get, and one that is owed.
export interface Dare {
  _id: string;
  text: string;
  addedBy: string;
  addedByName: string;
}

export interface OwedDare {
  userId: string;
  name: string;
  index: number;
  dare: string;
}

export interface WeekReport {
  weekKey: string;
  result: WeekResult | null;
  /** penalties: every task missed this week; cost = the points it took off. */
  members: { userId: string; name: string; xp: number; score?: Score; excusesLeft: number; penalties: (Occurrence & { cost?: number })[] }[];
}

export interface RangeReport {
  today: string;
  members: { userId: string; name: string }[];
  days: DaySummary[];
}

// GET /api/history: every task of every day, for the calendar.
export interface HistoryItem {
  taskId: string;
  name: string;
  time?: string;
  area?: string;
  /** planned: a coming day, worked out from the schedule. */
  status: Status | 'planned';
  progress: number;
  target: number;
  unit?: string;
  /** The day was reset: still shown, but it costs no points. */
  waived?: boolean;
}

export interface HistoryMember {
  state: DayState;
  done: number;
  total: number;
  failed: number;
  pending: number;
  waived: number;
  penalty: number;
  items: HistoryItem[];
}

export interface HistoryDay {
  date: string;
  members: Record<string, HistoryMember>;
}

export interface HistoryReport {
  today: string;
  members: { userId: string; name: string }[];
  days: HistoryDay[];
}

// GET /api/habits: one letter per day since the first time (see lib/habits.ts).
export interface HabitPerson {
  from: string;
  days: string;
  next: string | null;
  streak: number;
  best: number;
  done: number;
  due: number;
  rate: number | null;
  weekdays: { done: number; due: number }[];
}

export interface Habit {
  key: string;
  taskId: string;
  taskIds: string[];
  name: string;
  area: string;
  unit: string;
  target: number;
  time: string;
  people: Record<string, HabitPerson>;
}

/** All tasks together: `days` holds 0-4 for how much of the day was done. */
export interface OverallPerson {
  userId: string;
  name: string;
  from: string;
  days: string;
  done: number;
  streak: number;
  best: number;
}

export interface HabitReport {
  today: string;
  members: OverallPerson[];
  habits: Habit[];
}
