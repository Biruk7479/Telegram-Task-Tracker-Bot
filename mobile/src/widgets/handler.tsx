// Headless task for the home-screen widgets: draws them when Android asks
// (added, resized, every hour) and handles taps without opening the app.
//
// A tap on a task is saved on the phone first (the outbox) and every widget is
// redrawn from that straight away, before any network call. Only then is it
// sent to the server. So a tick shows instantly and is never lost, even if
// the server is asleep or there is no signal — it goes through on the next
// refresh. Android stops this task after 30 seconds, so the network part has
// tight time limits.
//
// Keeping the phone light: Android starts this task separately for every
// placed widget, often all at once. They share one server sync, a timed
// update skips the network while the saved board is under 10 minutes old,
// and the other widgets are only redrawn when their picture would change
// (draw.ts). The widget Android asked about is always drawn once.
import { getWidgetInfo, type WidgetTaskHandlerProps } from 'react-native-android-widget';
import { tapAction } from '../lib/api';
import { myOpenList } from '../lib/local';
import { enqueue, logWidget } from '../lib/outbox';
import { syncNotifications } from '../lib/notify';
import { loadSession } from '../lib/storage';
import type { WidgetData, WidgetName } from './components';
import { cachedWidgetData, cacheIsFresh, loadCachedMonth, loadWidgetData } from './data';
import { drawChanged, forget, isUpToDate, remember, signatureOf } from './draw';
import { loadWidgetPrefs, type WidgetPrefs } from './prefs';
import { isWidgetName, renderWidget, WIDGET_NAMES } from './render';

const FRESH_MS = 10 * 60_000;

// The month is a separate download; only fetch it when a Month widget is placed.
const monthPlaced = async () => (await getWidgetInfo('Month').catch(() => [])).length > 0;

// Draws the widget this task is for, unless it already shows exactly this.
// `always` skips that check: see the first draw in widgetTaskHandler.
function drawOwn(props: WidgetTaskHandlerProps, name: WidgetName, data: WidgetData, prefs: WidgetPrefs, { always = false } = {}) {
  const { widgetInfo } = props;
  const signature = signatureOf(name, data, widgetInfo, prefs);
  if (!always && isUpToDate(widgetInfo.widgetId, signature)) return false;
  props.renderWidget(renderWidget(name, data, widgetInfo, prefs));
  remember(widgetInfo.widgetId, signature);
  return true;
}

// Every other placed widget, from the same data; unchanged ones are skipped.
async function drawOthers(props: WidgetTaskHandlerProps, data: WidgetData, prefs: WidgetPrefs) {
  const month = data.month ?? await loadCachedMonth();
  await drawChanged(WIDGET_NAMES, (name) => (name === 'Month' ? { ...data, month } : data), prefs, { except: props.widgetInfo.widgetId })
    .catch(() => 0);
}

// Widgets updating at the same moment share one sync with the server.
let syncing: Promise<WidgetData> | null = null;
function syncOnce(options: { withMonth: boolean; forceMonth: boolean }) {
  if (!syncing) syncing = loadWidgetData(options).finally(() => { syncing = null; });
  return syncing;
}

async function handleToggle(props: WidgetTaskHandlerProps, name: WidgetName, prefs: WidgetPrefs) {
  const { clickActionData } = props;
  const taskId = String(clickActionData?.taskId ?? '');
  const date = String(clickActionData?.date ?? '');
  const before = await cachedWidgetData();
  if (!before.board || !before.meId) return;

  const item = myOpenList(before.board, before.meId).find((o) => o.taskId === taskId && o.date === date);
  if (!item) {
    await logWidget('Tapped a task that is no longer on today\'s list — refreshing');
    return;
  }
  await enqueue({ taskId, date, action: tapAction(item) });

  const after = await cachedWidgetData({ withMonth: await monthPlaced() });
  drawOwn(props, name, after, prefs);
  await drawOthers(props, after, prefs);
}

export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  const { widgetInfo, widgetAction, clickAction } = props;
  const name = widgetInfo.widgetName;
  if (widgetAction === 'WIDGET_DELETED') {
    forget(widgetInfo.widgetId);
    return;
  }
  if (!isWidgetName(name)) return;
  const prefs = await loadWidgetPrefs();
  const click = widgetAction === 'WIDGET_CLICK';

  if (click && clickAction === 'TOGGLE') {
    try {
      await handleToggle(props, name, prefs);
    } catch (err) {
      await logWidget(`Tap failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  } else {
    // Draw straight away from what the phone already has. After a reboot, or
    // when Android has closed the app, the widget is blank until this first
    // draw, and the server can take many seconds to answer.
    //
    // Android asked for this widget, so draw it even if we drew the same
    // picture before: the home screen may have dropped it. Right after the app
    // is installed or updated the launcher reloads Lizen's widgets and shows
    // "Loading your tasks…" again (seen on a TECNO). This happens about once
    // an hour per widget, so it costs little.
    try {
      drawOwn(props, name, await cachedWidgetData({ withMonth: name === 'Month' }), prefs, { always: true });
    } catch (err) {
      await logWidget(`Could not draw from the saved copy: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // A timed update (or a new or resized widget) needs no network while the
  // saved board is recent and no ticks are waiting. Taps always sync.
  if (!click && await cacheIsFresh(FRESH_MS)) return;

  const data = await syncOnce({ withMonth: await monthPlaced(), forceMonth: click });
  if (data.offline && data.syncing) await logWidget(`Server not reachable — ${data.syncing} tick(s) saved, will retry`);
  drawOwn(props, name, data, prefs);
  // Keep every widget in step, so the others find fresh data when their own
  // timer fires and skip the network.
  await drawOthers(props, data, prefs);

  if (!click) {
    // Timed updates also keep the phone's reminders current.
    const session = await loadSession();
    if (session && data.board && !data.offline) await syncNotifications(session, data.board).catch(() => {});
  }
}
