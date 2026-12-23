import type { WidgetPrefs } from './prefs';
import { WIDGETS, type Size, type WidgetData, type WidgetName } from './components';
import { makeLook } from './look';
import { NATIVE_WIDGETS } from './native';

// The widgets this JavaScript code draws. "My today" and "Everything" are
// drawn natively (native.ts); drawing on them from here would replace them
// with the old picture-based version.
export const WIDGET_NAMES = (Object.keys(WIDGETS) as WidgetName[]).filter((name) => !NATIVE_WIDGETS.includes(name));

export const isWidgetName = (name: string): name is WidgetName => name in WIDGETS && !NATIVE_WIDGETS.includes(name);

// Which member you are (0 = user 1, Zen; 1 = Lily): the default accent follows it.
const memberIndex = (data: WidgetData) =>
  Math.max(0, data.board?.members.findIndex((m) => m.userId === data.meId) ?? 0);

// "system" gives Android both versions to pick from; a chosen theme forces one.
export function renderWidget(name: WidgetName, data: WidgetData, size: Size, prefs: WidgetPrefs) {
  const Component = WIDGETS[name];
  const index = memberIndex(data);
  const light = <Component data={data} size={size} prefs={prefs} look={makeLook(prefs, false, index)} />;
  const dark = <Component data={data} size={size} prefs={prefs} look={makeLook(prefs, true, index)} />;
  if (prefs.theme === 'light') return light;
  if (prefs.theme === 'dark') return dark;
  return { light, dark };
}
