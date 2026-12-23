// Called by the app after every refresh (and when the widget settings change),
// so widgets update as soon as the app sees new data instead of waiting for
// Android's timer. The native widgets ("My today", "Everything") get the new
// login, look and board and redraw themselves (native.ts). The other widgets
// are drawn here, and only when their picture would change (see draw.ts), so
// the app's regular refresh costs the home screen nothing when nothing happened.
import { Platform } from 'react-native';
import type { Session } from '../lib/storage';
import type { Board, RangeReport } from '../lib/types';
import { loadOutbox } from '../lib/outbox';
import { cachedWidgetData, loadCachedMonth, loadMonth } from './data';
import { drawChanged, forgetAll } from './draw';
import { nativePendingTicks, newestCachedBoard, pushToNativeWidgets } from './native';
import { loadWidgetPrefs, type WidgetPrefs } from './prefs';
import { WIDGET_NAMES } from './render';

// `styleOnly`: just the look changed (Widgets tab), so draw from what the
// phone already has and skip the network, which makes style changes instant.
export async function refreshWidgets(
  session: Session | null,
  board?: Board | null,
  { prefs: given, styleOnly = false }: { prefs?: WidgetPrefs; styleOnly?: boolean } = {},
) {
  if (Platform.OS !== 'android') return;
  const prefs = given ?? await loadWidgetPrefs();
  const outbox = await loadOutbox();
  await pushToNativeWidgets(session, prefs, session ? await newestCachedBoard() : null, outbox).catch(() => {});

  const base = board && session
    ? { board, meId: session.user.telegramId, syncing: outbox.length + nativePendingTicks().length }
    : await cachedWidgetData();
  if (!session) forgetAll(); // logged out: every widget must change to the login notice
  // Only the Month widget needs the month, and only if one is placed.
  let month: Promise<RangeReport | null> | null = null;
  const monthOnce = () => (month ??= styleOnly || !session || !base.board
    ? loadCachedMonth()
    : loadMonth(session, base.board.today));
  await drawChanged(WIDGET_NAMES, async (name) => (name === 'Month' ? { ...base, month: await monthOnce() } : base), prefs)
    .catch(() => 0);
}
