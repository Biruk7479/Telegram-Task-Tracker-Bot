// The bridge to the native widgets, "My today", "Everything" and "One task"
// (modules/lizen-widgets). They draw and tick by themselves, in their own
// process, without JavaScript, which is what makes a tick on them instant.
// The app hands them what they cannot work out alone: the login, the look
// from the Widgets screen, the latest board, and ticks made in the app that
// are still waiting for the server. Ticks made on them come back through
// nativePendingTicks() so the app counts them too.
import LizenWidgets from '../../modules/lizen-widgets';
import type { PendingMark } from '../lib/outbox';
import { loadCachedBoard, normalizeServerUrl, type CachedBoard, type Session } from '../lib/storage';
import type { Board } from '../lib/types';
import { makeLook, type Color, type Look } from './look';
import { TEXT_SCALE, type WidgetPrefs } from './prefs';

/** Widgets drawn natively: the JavaScript widget code must leave these alone. */
export const NATIVE_WIDGETS: readonly string[] = ['Today', 'Board', 'Habit'];

const hex2 = (n: number) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, '0').toUpperCase();

// '#RRGGBB' or 'rgba(r, g, b, a)' → '#AARRGGBB', which Android reads.
export const toArgb = (c: Color): string => {
  if (c.startsWith('#')) return `#FF${c.slice(1, 7).toUpperCase()}`;
  const m = c.match(/rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\s*\)/);
  if (!m) return '#FF808080';
  return `#${hex2(Number(m[4]) * 255)}${hex2(Number(m[1]))}${hex2(Number(m[2]))}${hex2(Number(m[3]))}`;
};

const lookJson = (l: Look) => ({
  dark: l.dark,
  bgFrom: toArgb(l.bgFrom),
  bgTo: toArgb(l.bgTo),
  border: toArgb(l.border),
  text: toArgb(l.text),
  sub: toArgb(l.sub),
  faint: toArgb(l.faint),
  track: toArgb(l.track),
  accent: toArgb(l.accent),
  accentSoft: toArgb(l.accentSoft),
  onAccent: toArgb(l.onAccent),
  partner: toArgb(l.partner),
  danger: toArgb(l.danger),
  warn: toArgb(l.warn),
  good: toArgb(l.good),
  state: Object.fromEntries(Object.entries(l.state).map(([k, v]) => [k, toArgb(v)])),
  shadow: l.shadow,
});

// What was last handed over, so the app's regular refresh sends nothing when
// nothing changed (the board is the big part).
let lastConfig = '';
let lastBoardAt = 0;

export async function pushToNativeWidgets(
  session: Session | null,
  prefs: WidgetPrefs,
  cached: CachedBoard | null,
  appPending: PendingMark[],
) {
  if (!LizenWidgets) return;
  const members = cached?.board.members ?? [];
  const meIndex = session ? Math.max(0, members.findIndex((m) => m.userId === session.user.telegramId)) : 0;
  const looks = { l: lookJson(makeLook(prefs, false, meIndex)), d: lookJson(makeLook(prefs, true, meIndex)) };
  const common = { v: 1, theme: prefs.theme, showCompleted: prefs.showCompleted, textScale: TEXT_SCALE[prefs.textSize], looks };
  const config = JSON.stringify(session
    ? {
        ...common,
        loggedIn: true,
        serverUrl: normalizeServerUrl(session.serverUrl),
        token: session.token,
        meId: session.user.telegramId,
        appPending: appPending.map(({ taskId, date, action, amount, at }) => ({ taskId, date, action, amount, at })),
      }
    : { ...common, loggedIn: false });
  const sendBoard = !!session && !!cached && cached.fetchedAt > lastBoardAt;
  if (config === lastConfig && !sendBoard) return;
  await LizenWidgets.update(config, sendBoard && cached ? JSON.stringify(cached.board) : null, sendBoard && cached ? cached.fetchedAt : 0);
  lastConfig = config;
  if (sendBoard && cached) lastBoardAt = cached.fetchedAt;
  if (!session) lastBoardAt = 0;
}

/** Ticks made on a native widget that the server has not confirmed yet. */
export function nativePendingTicks(): PendingMark[] {
  if (!LizenWidgets) return [];
  try {
    const list = JSON.parse(LizenWidgets.pendingTicks());
    return Array.isArray(list) ? (list as PendingMark[]) : [];
  } catch {
    return [];
  }
}

/** The board the native widget fetched, when it is newer than the app's. */
export function nativeBoardIfNewer(than: CachedBoard | null): CachedBoard | null {
  if (!LizenWidgets) return null;
  try {
    const raw = LizenWidgets.cachedBoard();
    if (!raw) return null;
    const saved = JSON.parse(raw) as { fetchedAt: number; board: Board };
    return saved?.board && saved.fetchedAt > (than?.fetchedAt ?? 0) ? { board: saved.board, fetchedAt: saved.fetchedAt } : null;
  } catch {
    return null;
  }
}

/** The newest saved board: the app's, or the one a native widget fetched since. */
export async function newestCachedBoard(): Promise<CachedBoard | null> {
  const cached = await loadCachedBoard();
  return nativeBoardIfNewer(cached) ?? cached;
}

export function nativeWidgetLog(): string[] {
  if (!LizenWidgets) return [];
  try {
    const list = JSON.parse(LizenWidgets.log());
    return Array.isArray(list) ? list.map(String) : [];
  } catch {
    return [];
  }
}

export function clearNativeWidgetLog() {
  try {
    LizenWidgets?.clearLog();
  } catch {
    // Nothing to clear.
  }
}

/** True when this build has the one-task widget (Android, not the preview). */
export const canPinHabit = !!LizenWidgets;

/** Asks the launcher to place a one-task widget, already set to this task. */
export async function pinHabit(taskId: string, name: string): Promise<boolean> {
  try {
    return !!(await LizenWidgets?.pinHabit(taskId, name));
  } catch {
    return false;
  }
}
