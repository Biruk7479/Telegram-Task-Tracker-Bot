// Ticks that have not reached the server yet. Every mark (from the app or a
// widget) is saved here first and shown straight away, then sent; anything the
// server could not take yet (slow start, no signal) is retried on the next
// refresh. The cached board always has these applied, so a tick never "bounces
// back" while the server is catching up.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ApiError, mark } from './api';
import { applyLocally } from './local';
import type { Session } from './storage';
import type { Action, Board, Occurrence } from './types';
import { clearNativeWidgetLog, nativeWidgetLog } from '../widgets/native';

const OUTBOX_KEY = 'lizen.outbox';
const LOG_KEY = 'lizen.widgetLog';

export interface PendingMark {
  taskId: string;
  date: string;
  action: Action;
  amount?: number;
  at: number;
}

export async function loadOutbox(): Promise<PendingMark[]> {
  try {
    const raw = await AsyncStorage.getItem(OUTBOX_KEY);
    return raw ? (JSON.parse(raw) as PendingMark[]) : [];
  } catch {
    return [];
  }
}

const saveOutbox = (list: PendingMark[]) => AsyncStorage.setItem(OUTBOX_KEY, JSON.stringify(list));

// Quick double taps start overlapping widget tasks in the same JS runtime.
// Every read-modify-write of the outbox runs one after another so no tap is
// lost to a race; network calls happen outside that lock, so a tap never waits
// for a slow server before it is drawn.
let chain: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn);
  chain = run.catch(() => {});
  return run;
}

const keyOf = (m: PendingMark) => `${m.at}|${m.taskId}|${m.date}|${m.action}|${m.amount ?? ''}`;
// Marks being sent right now: an untick can no longer cancel them out, it is
// queued after them instead.
const inFlight = new Set<string>();

const inverse: Partial<Record<Action, Action>> = { done: 'undo', undo: 'done' };

// Adds a mark. A tick followed by an untick of the same item (or the other way
// round) that has not been sent yet cancels out instead of sending both.
export const enqueue = (m: Omit<PendingMark, 'at'>) => serial(async () => {
  const list = await loadOutbox();
  const last = [...list].reverse().find((x) => x.taskId === m.taskId && x.date === m.date);
  if (last && inverse[last.action] === m.action && !inFlight.has(keyOf(last))) {
    list.splice(list.lastIndexOf(last), 1);
  } else {
    list.push({ ...m, at: Date.now() });
  }
  await saveOutbox(list);
});

let flushing: Promise<{ sent: number; left: number; error?: string }> | null = null;

// Sends what is waiting, oldest first. Stops at the first network failure (the
// rest waits for the next try); drops marks the server refuses for good (a
// closed day, a deleted task) so one bad mark never blocks the others. Only
// one send runs at a time; a second caller shares the first one's result.
export function flushOutbox(session: Session, timeoutMs = 25000) {
  if (flushing) return flushing;
  flushing = (async () => {
    const snapshot = await loadOutbox();
    const finished = new Set<string>();
    let sent = 0;
    let error: string | undefined;
    for (const m of snapshot) {
      const key = keyOf(m);
      inFlight.add(key);
      try {
        await mark(session, { taskId: m.taskId, date: m.date, action: m.action, amount: m.amount }, timeoutMs);
        finished.add(key);
        sent++;
      } catch (err) {
        const status = err instanceof ApiError ? err.status : 0;
        error = err instanceof Error ? err.message : 'Could not reach the server';
        if (status >= 400 && status < 500 && status !== 401 && status !== 408 && status !== 429) {
          finished.add(key); // the server will never accept this one
          await logWidget(`Dropped a tick: ${error}`);
          continue;
        }
        break;
      } finally {
        inFlight.delete(key);
      }
    }
    const left = await serial(async () => {
      const current = (await loadOutbox()).filter((m) => !finished.has(keyOf(m)));
      await saveOutbox(current);
      return current.length;
    });
    return { sent, left, error: left ? error : undefined };
  })().finally(() => { flushing = null; });
  return flushing;
}

const sameItem = (o: Occurrence, m: PendingMark) => o.taskId === m.taskId && o.date === m.date;

// The board as it will look once the server has every waiting mark.
export function applyOutbox(board: Board, meId: string, list: PendingMark[]): Board {
  if (!list.length) return board;
  const apply = (items: Occurrence[], own: boolean) => items.map((o) => {
    if (!own || o.userId !== meId) return o;
    return list.filter((m) => sameItem(o, m)).reduce((acc, m) => applyLocally(acc, m.action, m.amount), o);
  });
  return {
    ...board,
    members: board.members.map((m) => {
      const own = m.userId === meId;
      const items = apply(m.items, own);
      return {
        ...m,
        items,
        yesterdayPending: apply(m.yesterdayPending, own),
        done: items.filter((o) => o.status === 'done').length,
      };
    }),
  };
}

// A short rolling log of widget problems, shown on the Widgets screen so a
// tick that did not go through is never silent.
export async function logWidget(line: string) {
  try {
    const raw = await AsyncStorage.getItem(LOG_KEY);
    const list: string[] = raw ? JSON.parse(raw) : [];
    const stamp = new Date().toLocaleString('en-GB', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: 'short' });
    list.unshift(`${stamp} · ${line}`);
    await AsyncStorage.setItem(LOG_KEY, JSON.stringify(list.slice(0, 20)));
  } catch {
    // Logging must never break a widget.
  }
}

// The native widgets keep their own log (native.ts); both are shown together.
export async function loadWidgetLog(): Promise<string[]> {
  let own: string[] = [];
  try {
    const raw = await AsyncStorage.getItem(LOG_KEY);
    own = raw ? JSON.parse(raw) : [];
  } catch {
    own = [];
  }
  return [...nativeWidgetLog(), ...own].slice(0, 20);
}

export const clearWidgetLog = async () => {
  clearNativeWidgetLog();
  await AsyncStorage.removeItem(LOG_KEY);
};
