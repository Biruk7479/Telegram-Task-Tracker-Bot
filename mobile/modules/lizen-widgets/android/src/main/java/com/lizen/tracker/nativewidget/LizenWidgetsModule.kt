// What the app's JavaScript calls (modules/lizen-widgets/index.ts): hand the
// native widgets the login, the look and the latest board, and read back the
// ticks made on a widget that the server has not confirmed yet.
package com.lizen.tracker.nativewidget

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class LizenWidgetsModule : Module() {
  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw IllegalStateException("No app context")

  override fun definition() = ModuleDefinition {
    Name("LizenWidgets")

    // Saves what changed and has the widget process redraw (which also wakes
    // it, so the next tap on a widget is even quicker). True when something changed.
    AsyncFunction("update") { config: String, board: String?, fetchedAt: Double ->
      val ctx = context
      val before = Store.config(ctx)
      var changed = false
      if (Store.read(ctx, "config.json") != config) {
        Store.write(ctx, "config.json", config)
        changed = true
      }
      val next = Config.parse(config)
      if (next?.loggedIn != true) {
        // Logged out: nothing of the old account stays on the home screen.
        listOf("board.json", "outbox.json", "status.json").forEach { Store.delete(ctx, it) }
        Habits.clear(ctx)
      } else {
        val savedBoard = board != null && Store.saveBoard(ctx, board, fetchedAt.toLong())
        changed = changed || savedBoard
        // The app just reached the server with this login, or logged in again.
        if ((savedBoard || before?.token != next.token) && Store.status(ctx).loginExpired) {
          Store.saveStatus(ctx, offline = false, loginExpired = false)
        }
      }
      if (changed) ctx.sendBroadcast(Intents.action(ctx, Intents.RENDER))
      if (next?.loggedIn == true && Store.outbox(ctx).isNotEmpty()) ctx.sendBroadcast(Intents.action(ctx, Intents.SYNC))
      changed
    }

    /** The widget's waiting ticks, as JSON (the same shape as the app's outbox). */
    Function("pendingTicks") {
      Store.read(context, "outbox.json") ?: "[]"
    }

    /** The board the widget last fetched, as {fetchedAt, board} JSON, or null. */
    Function("cachedBoard") {
      Store.read(context, "board.json")
    }

    // Asks the launcher to put a one-task widget on the home screen, already
    // set to this task. False when the launcher cannot do that.
    AsyncFunction("pinHabit") { taskId: String, name: String ->
      val ctx = context
      val mgr = AppWidgetManager.getInstance(ctx)
      if (Build.VERSION.SDK_INT < 26 || !mgr.isRequestPinAppWidgetSupported) {
        false
      } else {
        val choice = HabitChoice(taskId, name)
        Habits.expect(ctx, choice)
        mgr.requestPinAppWidget(ComponentName(ctx.packageName, Render.HABIT), null, Intents.pinned(ctx, choice))
      }
    }

    Function("log") {
      Store.read(context, "log.json") ?: "[]"
    }

    Function("clearLog") {
      Store.delete(context, "log.json")
    }
  }
}
