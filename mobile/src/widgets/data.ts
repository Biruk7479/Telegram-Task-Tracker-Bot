// Loads what the widgets draw. Runs in the headless task too, so it only uses
// storage and fetch. Waiting ticks (the outbox) are sent first and always
// drawn on top of whatever the server returned; on any network failure it
// falls back to the last saved board.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fetchBoard, fetchRange } from '../lib/api';
import { applyOutbox, flushOutbox, loadOutbox } from '../lib/outbox';
import { loadSession, type Session } from '../lib/storage';
import type { RangeReport } from '../lib/types';
import type { WidgetData } from './components';
import { nativePendingTicks, newestCachedBoard } from './native';

const MONTH_KEY = 'lizen.month';

const monthBounds = (today: string) => {
  const [y, m] = today.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const pad = (n: number) => String(n).padStart(2, '0');
  return { from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(last)}` };
};

export async function loadCachedMonth(): Promise<RangeReport | null> {
  const raw = await AsyncStorage.getItem(MONTH_KEY).catch(() => null);
  return raw ? (JSON.parse(raw) as RangeReport) : null;
}

// The month only changes as days are ticked, so it is fetched at most every
// 15 minutes (a tap on a widget forces it).
const MONTH_TTL = 15 * 60_000;
let monthFetched: { at: number; from: string } | null = null;

export async function loadMonth(session: Session, today: string, timeoutMs = 8000, { force = false } = {}): Promise<RangeReport | null> {
  const { from, to } = monthBounds(today);
  if (!force && monthFetched && monthFetched.from === from && Date.now() - monthFetched.at < MONTH_TTL) {
    const cached = await loadCachedMonth();
    if (cached) return cached;
  }
  try {
    const month = await fetchRange(session, from, to, timeoutMs);
    await AsyncStorage.setItem(MONTH_KEY, JSON.stringify(month));
    monthFetched = { at: Date.now(), from };
    return month;
  } catch {
    return loadCachedMonth();
  }
}

// Ticks not on the server yet: the app's, and those made on a native widget
// (which sends its own; they are only drawn here).
const waitingTicks = async () => [...await loadOutbox(), ...nativePendingTicks()];

// Draws from the phone's saved state only — instant, no network. Used right
// after a tap so every widget shows the tick straight away.
export async function cachedWidgetData({ withMonth = false } = {}): Promise<WidgetData> {
  const session = await loadSession();
  if (!session) return { board: null, meId: null, loggedOut: true };
  const meId = session.user.telegramId;
  const [cached, outbox] = await Promise.all([newestCachedBoard(), waitingTicks()]);
  const board = cached ? applyOutbox(cached.board, meId, outbox) : null;
  return { board, meId, month: withMonth ? await loadCachedMonth() : null, syncing: outbox.length };
}

// Timeouts keep the whole widget task well inside the 30 seconds Android
// gives it, even when the server is slow to wake up.
/** The saved board is recent enough that a timed widget update needs no network. */
export async function cacheIsFresh(maxAgeMs: number) {
  const [cached, outbox] = await Promise.all([newestCachedBoard(), loadOutbox()]);
  return !!cached && outbox.length === 0 && Date.now() - cached.fetchedAt < maxAgeMs;
}

export async function loadWidgetData({ withMonth = false, flushMs = 10000, boardMs = 8000, monthMs = 6000, forceMonth = false } = {}): Promise<WidgetData> {
  const session = await loadSession();
  if (!session) return { board: null, meId: null, loggedOut: true };
  const meId = session.user.telegramId;

  const flushed = await flushOutbox(session, flushMs);
  // If the server could not take the waiting ticks it will not answer a board
  // request either: skip straight to the saved board.
  const unreachable = flushed.left > 0 && !!flushed.error;

  let raw = null;
  let offline = unreachable;
  if (!unreachable) {
    try {
      raw = await fetchBoard(session, boardMs);
    } catch {
      offline = true;
    }
  }
  if (!raw) raw = (await newestCachedBoard())?.board ?? null;

  const outbox = await waitingTicks();
  const board = raw ? applyOutbox(raw, meId, outbox) : null;
  const month = withMonth && board ? (offline ? await loadCachedMonth() : await loadMonth(session, board.today, monthMs, { force: forceMonth })) : null;
  return { board, meId, month, offline, syncing: outbox.length };
}
