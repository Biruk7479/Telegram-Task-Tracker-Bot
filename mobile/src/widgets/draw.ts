// Draws home-screen widgets, but only when the picture would change.
//
// Every draw turns the whole widget into a full-size image (twice when it
// follows the phone's light/dark mode), saves it as a PNG, and makes the home
// screen load it again. On a slow phone that is what makes the launcher
// stutter, so a widget whose data, size, look and overdue state are the same
// as last time is left alone.
//
// The memory of what was drawn lives only as long as this JavaScript runtime
// (shared by the app and the widget task). After the process is restarted the
// first draw always happens, which is what a reboot needs.
import { getWidgetInfo, requestWidgetUpdateById, type WidgetInfo } from 'react-native-android-widget';
import { clockKey, type WidgetData, type WidgetName } from './components';
import type { WidgetPrefs } from './prefs';
import { renderWidget } from './render';

const lastDrawn = new Map<number, string>();

// djb2 over the JSON: cheap, and a clash only costs one skipped redraw.
const hash = (text: string) => {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return `${text.length}:${h >>> 0}`;
};

export function signatureOf(name: WidgetName, data: WidgetData, info: Pick<WidgetInfo, 'width' | 'height'>, prefs: WidgetPrefs) {
  // `now` is the server's clock and changes on every fetch; nothing draws it.
  const board = data.board ? { ...data.board, now: undefined } : null;
  return hash(JSON.stringify([
    name, info.width, info.height, prefs, clockKey(data),
    data.meId, !!data.loggedOut, !!data.offline, data.syncing ?? 0,
    board, name === 'Month' ? data.month ?? null : null,
  ]));
}

/** True when this widget already shows exactly this. */
export const isUpToDate = (widgetId: number, signature: string) => lastDrawn.get(widgetId) === signature;

export const remember = (widgetId: number, signature: string) => { lastDrawn.set(widgetId, signature); };

export const forget = (widgetId: number) => { lastDrawn.delete(widgetId); };

/** Next draw of every widget happens even if nothing changed (style changes, logout). */
export const forgetAll = () => lastDrawn.clear();

// Redraws each placed widget of these kinds whose picture changed. `dataFor`
// may load extra data (the Month widget's month) only when it is needed.
export async function drawChanged(
  names: readonly WidgetName[],
  dataFor: (name: WidgetName) => WidgetData | Promise<WidgetData>,
  prefs: WidgetPrefs,
  { except }: { except?: number } = {},
) {
  let drawn = 0;
  for (const name of names) {
    const placed = await getWidgetInfo(name).catch(() => [] as WidgetInfo[]);
    if (!placed.length) continue;
    const data = await dataFor(name);
    for (const info of placed) {
      if (info.widgetId === except) continue;
      const signature = signatureOf(name, data, info, prefs);
      if (isUpToDate(info.widgetId, signature)) continue;
      await requestWidgetUpdateById({
        widgetName: name,
        widgetId: info.widgetId,
        renderWidget: (current) => renderWidget(name, data, current, prefs),
      }).then(() => remember(info.widgetId, signature), () => forget(info.widgetId));
      drawn++;
    }
  }
  return drawn;
}
