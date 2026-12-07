// Called by the app after every refresh (and when the widget settings change),
// so widgets update as soon as the app sees new data instead of waiting for
// Android's 30-minute timer.
import { Platform } from 'react-native';
import { requestWidgetUpdate } from 'react-native-android-widget';
import type { Session } from '../lib/storage';
import type { Board } from '../lib/types';
import { loadOutbox } from '../lib/outbox';
import { cachedWidgetData, loadCachedMonth, loadMonth } from './data';
import { loadWidgetPrefs, type WidgetPrefs } from './prefs';
import { renderWidget, WIDGET_NAMES } from './render';

// `styleOnly`: just the look changed (Widgets tab), so draw from what the
// phone already has and skip the network, which makes style changes instant.
export async function refreshWidgets(
  session: Session | null,
  board?: Board | null,
  { prefs: given, styleOnly = false }: { prefs?: WidgetPrefs; styleOnly?: boolean } = {},
) {
  if (Platform.OS !== 'android') return;
  const prefs = given ?? await loadWidgetPrefs();
  const base = board && session
    ? { board, meId: session.user.telegramId, syncing: (await loadOutbox()).length }
    : await cachedWidgetData();
  // Only the Month widget needs the month; the others never wait for it.
  const monthFor = async () => (styleOnly || !session || !base.board
    ? loadCachedMonth()
    : loadMonth(session, base.board.today));
  await Promise.all(WIDGET_NAMES.map((name) =>
    requestWidgetUpdate({
      widgetName: name,
      renderWidget: async (info) => renderWidget(name, name === 'Month' ? { ...base, month: await monthFor() } : base, info, prefs),
    }).catch(() => {})));
}
