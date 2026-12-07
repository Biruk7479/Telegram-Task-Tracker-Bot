// Headless task for the home-screen widgets: draws them when Android asks
// (added, resized, every 30 minutes) and handles taps without opening the app.
//
// A tap on a task is saved on the phone first (the outbox) and every widget is
// redrawn from that straight away, before any network call. Only then is it
// sent to the server. So a tick shows instantly and is never lost, even if
// the server is asleep or there is no signal — it goes through on the next
// refresh. Android stops this task after 30 seconds, so the network part has
// tight time limits.
import { requestWidgetUpdate, type WidgetTaskHandlerProps } from 'react-native-android-widget';
import { tapAction } from '../lib/api';
import { myOpenList } from '../lib/local';
import { enqueue, logWidget } from '../lib/outbox';
import { syncNotifications } from '../lib/notify';
import { loadSession } from '../lib/storage';
import type { WidgetData } from './components';
import { cachedWidgetData, loadCachedMonth, loadWidgetData } from './data';
import { loadWidgetPrefs, type WidgetPrefs } from './prefs';
import { isWidgetName, renderWidget, WIDGET_NAMES } from './render';

// Redraw every other placed widget from the same data (launchers ignore names
// that have no widget placed).
async function redrawOthers(except: string, data: WidgetData, prefs: WidgetPrefs) {
  const month = data.month ?? await loadCachedMonth();
  for (const name of WIDGET_NAMES) {
    if (name === except) continue;
    await requestWidgetUpdate({
      widgetName: name,
      renderWidget: (info) => renderWidget(name, name === 'Month' ? { ...data, month } : data, info, prefs),
    }).catch(() => {});
  }
}

async function handleToggle(props: WidgetTaskHandlerProps, prefs: WidgetPrefs) {
  const { widgetInfo, clickActionData } = props;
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

  const after = await cachedWidgetData({ withMonth: widgetInfo.widgetName === 'Month' });
  props.renderWidget(renderWidget(widgetInfo.widgetName as never, after, widgetInfo, prefs));
  await redrawOthers(widgetInfo.widgetName, after, prefs);
}

export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  const { widgetInfo, widgetAction, clickAction } = props;
  const name = widgetInfo.widgetName;
  if (!isWidgetName(name) || widgetAction === 'WIDGET_DELETED') return;
  const prefs = await loadWidgetPrefs();
  const click = widgetAction === 'WIDGET_CLICK';

  if (click && clickAction === 'TOGGLE') {
    try {
      await handleToggle(props, prefs);
    } catch (err) {
      await logWidget(`Tap failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  } else {
    // Always draw straight away from what the phone already has. After a
    // reboot, or when Android has closed the app, the widget is blank until
    // this first draw, and the server can take many seconds to answer.
    try {
      props.renderWidget(renderWidget(name, await cachedWidgetData({ withMonth: name === 'Month' }), widgetInfo, prefs));
    } catch (err) {
      await logWidget(`Could not draw from the saved copy: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  const data = await loadWidgetData({ withMonth: name === 'Month' });
  if (data.offline && data.syncing) await logWidget(`Server not reachable — ${data.syncing} tick(s) saved, will retry`);
  props.renderWidget(renderWidget(name, data, widgetInfo, prefs));

  if (click) {
    // A tap changes what every widget shows; keep them in step.
    await redrawOthers(name, data, prefs);
  } else {
    // Periodic updates also keep the phone's reminders current.
    const session = await loadSession();
    if (session && data.board && !data.offline) await syncNotifications(session, data.board).catch(() => {});
  }
}
