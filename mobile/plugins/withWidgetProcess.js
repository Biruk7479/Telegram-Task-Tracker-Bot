// The native widgets (modules/lizen-widgets) run in their own ":widget"
// process, so a tap on a widget never waits for React Native to start.
// Android runs MainApplication.onCreate in every process of the app, so this
// plugin makes it return early there: no React Native, no Expo modules, just
// the widget code. onConfigurationChanged is skipped there too, as the Expo
// modules it notifies were never started in that process.
const { withMainApplication } = require('expo/config-plugins');

const CHECK = 'com.lizen.tracker.nativewidget.WidgetProcess.isWidgetProcess(this)';

function patch(src) {
  if (src.includes(CHECK)) return src;
  let out = src.replace(
    /(override fun onCreate\(\) \{\s*\n(\s*)super\.onCreate\(\)\n)/,
    (m, head, indent) => `${head}${indent}// The widget process only draws the native widgets (plugins/withWidgetProcess.js).\n${indent}if (${CHECK}) return\n`,
  );
  out = out.replace(
    /(override fun onConfigurationChanged\(newConfig: Configuration\) \{\s*\n(\s*)super\.onConfigurationChanged\(newConfig\)\n)/,
    (m, head, indent) => `${head}${indent}if (${CHECK}) return\n`,
  );
  const count = out.split(CHECK).length - 1;
  if (count !== 2) {
    throw new Error(`withWidgetProcess: could not patch MainApplication (patched ${count} of 2 places). Check its onCreate and onConfigurationChanged.`);
  }
  return out;
}

module.exports = function withWidgetProcess(config) {
  return withMainApplication(config, (cfg) => {
    if (cfg.modResults.language !== 'kt') throw new Error('withWidgetProcess: expected a Kotlin MainApplication');
    cfg.modResults.contents = patch(cfg.modResults.contents);
    return cfg;
  });
};

module.exports.patch = patch;
