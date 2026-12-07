// Called by the app after every refresh (and when the widget settings change),
// so widgets update as soon as the app sees new data instead of waiting for
// Android's 30-minute timer.
import { Platform } from 'react-native';
import { requestWidgetUpdate } from 'react-native-android-widget';
import type { Session } from '../lib/storage';
import type { Board } from '../lib/types';
import { loadOutbox } from '../lib/outbox';
import { cachedWidgetData, loadMonth } from './data';
import { loadWidgetPrefs } from './prefs';
import { renderWidget, WIDGET_NAMES } from './render';

export async function refreshWidgets(session: Session | null, board?: Board | null) {
  if (Platform.OS !== 'android') return;
  const prefs = await loadWidgetPrefs();
  const base = board && session
    ? { board, meId: session.user.telegramId, syncing: (await loadOutbox()).length }
    : await cachedWidgetData();
  for (const name of WIDGET_NAMES) {
    requestWidgetUpdate({
      widgetName: name,
      renderWidget: async (info) => {
        const month = name === 'Month' && session && base.board ? await loadMonth(session, base.board.today) : undefined;
        return renderWidget(name, month !== undefined ? { ...base, month } : base, info, prefs);
      },
    }).catch(() => {});
  }
}
