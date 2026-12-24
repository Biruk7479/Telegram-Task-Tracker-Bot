// Taps, timers and the threads that run them, all in the ":widget" process.
//
// A tap on a task goes: ActionReceiver → Ticks.tap saves it in the outbox →
// Render.all redraws every widget from the files → Sync sends it to the
// server and fetches a fresh board → Render.all again. The first redraw needs
// no network, so the tick shows straight away; the rest happens after.
package com.lizen.tracker.nativewidget

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

internal object Work {
  /** Every redraw and every outbox change, one after another, so a redraw never shows an older state over a newer one. */
  val fast = Executors.newSingleThreadExecutor { r -> Thread(r, "lizen-widget").apply { priority = Thread.MAX_PRIORITY } }

  private const val FRESH_MS = 10 * 60_000L

  /** Small things that happen a moment later. */
  private val later = Executors.newSingleThreadScheduledExecutor()

  fun render(ctx: Context, refreshing: Boolean = false, tapped: Int = 0) {
    try {
      Render.all(ctx, refreshing, tapped)
    } catch (e: Exception) {
      Store.log(ctx, "Could not draw the widgets: ${e.message}")
    }
  }

  /**
   * Ends the broadcast at once and syncs on. Android hands over one broadcast at
   * a time, so holding on to it until the server answers would make the next tap
   * wait just as long. SyncJob keeps the process running until the sync is done.
   */
  fun sync(ctx: Context, result: BroadcastReceiver.PendingResult?) {
    Sync.kick(ctx)
    SyncJob.now(ctx)
    result?.finish()
  }

  /** Android asked for the widgets (added, every hour, after a reboot or an update). */
  fun onSystemUpdate(context: Context, result: BroadcastReceiver.PendingResult?) {
    val ctx = context.applicationContext
    fast.execute {
      render(ctx)
      val config = Store.config(ctx)
      val stale = System.currentTimeMillis() - Store.boardFetchedAt(ctx) > FRESH_MS
      val habits = Render.ids(ctx, Render.HABIT).isNotEmpty() && Habits.report(ctx) == null
      if (config?.loggedIn == true && (stale || habits || Store.outbox(ctx).isNotEmpty())) sync(ctx, result) else result?.finish()
    }
  }

  /** Resized: draw at the new size, no network. */
  fun onResize(context: Context, result: BroadcastReceiver.PendingResult?) {
    val ctx = context.applicationContext
    fast.execute {
      render(ctx)
      result?.finish()
    }
  }

  /** One-task widgets were taken off the home screen. */
  fun onHabitsDeleted(context: Context, ids: IntArray) {
    val ctx = context.applicationContext
    fast.execute {
      try {
        Habits.forget(ctx, ids)
      } catch (_: Exception) {
        // Only leaves an unused line in the file.
      }
    }
  }

  /**
   * A task just got done, and the tick is already on the screen: confetti on its
   * widgets, then a redraw without it. Call on `fast`.
   */
  fun celebrate(ctx: Context, done: Done) {
    // The other widgets only have confetti for a whole day.
    fun draw() = if (done.wholeDay) render(ctx) else try {
      Render.habits(ctx)
    } catch (e: Exception) {
      Store.log(ctx, "Could not draw One task: ${e.message}")
    }
    Burst.start(done)
    draw()
    later.schedule({ fast.execute { draw() } }, Burst.LENGTH_MS + 60, TimeUnit.MILLISECONDS)
    // A second beat right after the tap's own tick; three when that was the whole day.
    later.schedule({ pulse(ctx, done.wholeDay) }, 90, TimeUnit.MILLISECONDS)
  }

  private fun pulse(ctx: Context, long: Boolean) = vibrate(ctx) {
    when {
      long -> VibrationEffect.createWaveform(longArrayOf(0, 18, 90, 18, 90, 45), -1)
      Build.VERSION.SDK_INT >= 29 -> VibrationEffect.createPredefined(VibrationEffect.EFFECT_CLICK)
      else -> VibrationEffect.createOneShot(18, VibrationEffect.DEFAULT_AMPLITUDE)
    }
  }

  /** A short tap feel, like the app's tick. */
  fun buzz(ctx: Context) = vibrate(ctx) {
    if (Build.VERSION.SDK_INT >= 29) VibrationEffect.createPredefined(VibrationEffect.EFFECT_TICK)
    else VibrationEffect.createOneShot(12, VibrationEffect.DEFAULT_AMPLITUDE)
  }

  private fun vibrate(ctx: Context, effect: () -> VibrationEffect) {
    if (Build.VERSION.SDK_INT < 26) return
    try {
      val vibrator = if (Build.VERSION.SDK_INT >= 31) {
        ctx.getSystemService(VibratorManager::class.java)?.defaultVibrator
      } else {
        @Suppress("DEPRECATION")
        ctx.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
      } ?: return
      vibrator.vibrate(effect())
    } catch (_: Exception) {
      // No vibration is fine.
    }
  }
}

/** A task that a tap just finished. */
internal class Done(val taskId: String, val wholeDay: Boolean)

/** The confetti that is on the widgets right now, if any. */
internal object Burst {
  const val LENGTH_MS = 1550L
  @Volatile private var done: Done? = null
  @Volatile private var until = 0L

  fun start(d: Done) {
    done = d
    until = SystemClock.elapsedRealtime() + LENGTH_MS
  }

  fun stop() {
    done = null
  }

  fun now(): Done? = done?.takeIf { SystemClock.elapsedRealtime() < until }
}

internal object Ticks {
  /** Saves a tap on one of your own tasks. Returns the task when that finished it. */
  fun tap(ctx: Context, taskId: String, date: String): Done? {
    val snap = Store.snapshot(ctx)
    val config = snap.config ?: return null
    val board = snap.board ?: return null
    if (!config.loggedIn) return null
    val me = board.members.firstOrNull { it.userId == config.meId } ?: return null
    val item = (me.yesterday + me.items).firstOrNull { it.taskId == taskId && it.date == date }
    if (item == null) {
      Store.log(ctx, "Tapped a task that is no longer on today's list — refreshing")
      return null
    }
    if (item.status == "void") return null
    val action = Rules.tapAction(item)
    synchronized(Store.outboxLock) {
      val list = Store.outbox(ctx).toMutableList()
      Rules.enqueue(list, Mark(taskId, date, action, null, System.currentTimeMillis()), Sync.inFlight)
      Store.saveOutbox(ctx, list)
    }
    if (item.status == "done" || Rules.apply(item, action, null).status != "done") return null
    return Done(taskId, item.date == board.today && me.done + 1 == me.total)
  }
}

internal object Intents {
  const val TICK = "com.lizen.tracker.widget.TICK"
  const val REFRESH = "com.lizen.tracker.widget.REFRESH"
  const val SYNC = "com.lizen.tracker.widget.SYNC"
  const val RENDER = "com.lizen.tracker.widget.RENDER"
  const val TIMER = "com.lizen.tracker.widget.TIMER"
  const val PINNED = "com.lizen.tracker.widget.PINNED"
  const val TASK_ID = "taskId"
  const val NAME = "name"
  const val DATE = "date"

  private const val IMMUTABLE = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT

  /** An explicit broadcast to ActionReceiver, sent with the foreground priority so it is handled at once. */
  fun action(ctx: Context, action: String): Intent =
    Intent(ctx, ActionReceiver::class.java).setAction(action).addFlags(Intent.FLAG_RECEIVER_FOREGROUND)

  fun openApp(ctx: Context): PendingIntent {
    val launch = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)
      ?: Intent(Intent.ACTION_MAIN).setPackage(ctx.packageName)
    launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
    return PendingIntent.getActivity(ctx, 1, launch, IMMUTABLE)
  }

  fun addTask(ctx: Context): PendingIntent {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse("lizen://task/new"))
      .setPackage(ctx.packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    return PendingIntent.getActivity(ctx, 2, intent, IMMUTABLE)
  }

  fun refresh(ctx: Context): PendingIntent = PendingIntent.getBroadcast(ctx, 3, action(ctx, REFRESH), IMMUTABLE)

  /** The list's shared tap: each row fills in its task (TodayListService). Android 12+ needs it mutable for that. */
  fun tickTemplate(ctx: Context): PendingIntent {
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
    return PendingIntent.getBroadcast(ctx, 4, action(ctx, TICK), flags)
  }

  /** A tap on one task row of "Everything" (its own intent, told apart by the data URI). */
  fun tick(ctx: Context, taskId: String, date: String, widgetId: Int = 0): PendingIntent {
    val intent = action(ctx, TICK)
      .setData(Uri.parse("lizen://tick/${Uri.encode(taskId)}/${Uri.encode(date)}/$widgetId"))
      .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId)
      .putExtra(TASK_ID, taskId)
      .putExtra(DATE, date)
    return PendingIntent.getBroadcast(ctx, 5, intent, IMMUTABLE)
  }

  /** Opens the list of tasks for a one-task widget. */
  fun chooseTask(ctx: Context, widgetId: Int): PendingIntent {
    val intent = Intent(ctx, HabitPickerActivity::class.java)
      .setData(Uri.parse("lizen://choose/$widgetId"))
      .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
    return PendingIntent.getActivity(ctx, 7, intent, IMMUTABLE)
  }

  /** A task's own page in the app. */
  fun openHabit(ctx: Context, key: String?): PendingIntent {
    if (key.isNullOrEmpty()) return openApp(ctx)
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse("lizen://habit/${Uri.encode(key)}"))
      .setPackage(ctx.packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    return PendingIntent.getActivity(ctx, 8, intent, IMMUTABLE)
  }

  /** The launcher's answer when the app asked it to place a one-task widget. Android fills in the widget's id, so it must be mutable. */
  fun pinned(ctx: Context, choice: HabitChoice): PendingIntent {
    val intent = action(ctx, PINNED).putExtra(TASK_ID, choice.taskId).putExtra(NAME, choice.name)
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
    return PendingIntent.getBroadcast(ctx, 9, intent, flags)
  }

  fun timer(ctx: Context): PendingIntent = PendingIntent.getBroadcast(ctx, 6, action(ctx, TIMER), IMMUTABLE)
}

/** Taps and wake-ups for the widgets. */
class ActionReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val ctx = context.applicationContext
    val result = goAsync()
    when (intent.action) {
      Intents.TICK -> {
        val taskId = intent.getStringExtra(Intents.TASK_ID) ?: ""
        val date = intent.getStringExtra(Intents.DATE) ?: ""
        val widgetId = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, 0)
        Work.buzz(ctx)
        Work.fast.execute {
          Burst.stop()
          val done = try {
            Ticks.tap(ctx, taskId, date)
          } catch (e: Exception) {
            Store.log(ctx, "Tap failed: ${e.message}")
            null
          }
          Work.render(ctx, tapped = widgetId)
          if (done != null) Work.celebrate(ctx, done)
          Work.sync(ctx, result)
        }
      }
      Intents.REFRESH -> Work.fast.execute {
        Work.render(ctx, refreshing = true)
        Work.sync(ctx, result)
      }
      Intents.PINNED -> Work.fast.execute {
        val id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID)
        val taskId = intent.getStringExtra(Intents.TASK_ID)
        if (id != AppWidgetManager.INVALID_APPWIDGET_ID && taskId != null) {
          Habits.choose(ctx, id, HabitChoice(taskId, intent.getStringExtra(Intents.NAME) ?: ""))
          Habits.expectDone(ctx)
        }
        Work.render(ctx)
        Work.sync(ctx, result)
      }
      Intents.SYNC -> Work.sync(ctx, result)
      Intents.TIMER -> Work.fast.execute {
        Work.render(ctx)
        // At the start of a new day the board itself has to come from the server.
        val board = Store.board(ctx)?.first
        if (board != null && board.today != Timer.dayKey(board.closeHour)) Work.sync(ctx, result) else result.finish()
      }
      else -> Work.fast.execute {
        Work.render(ctx)
        result.finish()
      }
    }
  }
}

/**
 * Wakes the widgets when something on them changes with the clock alone: a
 * task becoming overdue, or a new day starting. Not exact and never wakes a
 * sleeping phone; it fires when the screen is next on.
 */
internal object Timer {
  private val KEY = SimpleDateFormat("yyyy-MM-dd", Locale.US)

  /** Today's date as the server counts days (they start at closeHour). */
  fun dayKey(closeHour: Int): String {
    val c = Calendar.getInstance()
    c.add(Calendar.HOUR_OF_DAY, -closeHour)
    return synchronized(KEY) { KEY.format(c.time) }
  }

  fun schedule(ctx: Context, snap: Snapshot) {
    val board = snap.board ?: return
    if (snap.config?.loggedIn != true) return
    val now = System.currentTimeMillis()
    // The next day start.
    val next = Calendar.getInstance().apply {
      set(Calendar.HOUR_OF_DAY, board.closeHour)
      set(Calendar.MINUTE, 0)
      set(Calendar.SECOND, 30)
      if (timeInMillis <= now) add(Calendar.DAY_OF_MONTH, 1)
    }.timeInMillis
    var at = next
    // The next open task to pass its time today.
    for (m in board.members) {
      for (o in m.items) {
        if (o.status != "pending" || o.time == null || o.date != board.today) continue
        val t = timeOf(board.today, o.time, board.closeHour) ?: continue
        if (t > now && t < at) at = t + 30_000
      }
    }
    try {
      val am = ctx.getSystemService(AlarmManager::class.java) ?: return
      am.set(AlarmManager.RTC, at, Intents.timer(ctx))
    } catch (_: Exception) {
      // Without it the widget still updates every hour.
    }
  }

  /** When a task's clock time falls, on the day it belongs to (times before closeHour are after midnight). */
  private fun timeOf(day: String, hhmm: String, closeHour: Int): Long? = try {
    val date: Date = synchronized(KEY) { KEY.parse(day) } ?: return null
    val (h, m) = hhmm.split(":").map { it.toInt() }
    Calendar.getInstance().apply {
      time = date
      set(Calendar.HOUR_OF_DAY, h)
      set(Calendar.MINUTE, m)
      set(Calendar.SECOND, 0)
      if (h < closeHour) add(Calendar.DAY_OF_MONTH, 1)
    }.timeInMillis
  } catch (_: Exception) {
    null
  }
}

/** The widgets still drawn by the JavaScript side: told to update after a tick reaches the server, if any are placed. */
internal object OtherWidgets {
  private val NAMES = listOf("Next", "Progress", "Together", "Duel", "Partner", "Week", "Month")

  fun poke(ctx: Context) {
    val mgr = AppWidgetManager.getInstance(ctx)
    for (name in NAMES) {
      try {
        val cn = ComponentName(ctx.packageName, "com.lizen.tracker.widget.$name")
        val ids = mgr.getAppWidgetIds(cn)
        if (ids.isEmpty()) continue
        ctx.sendBroadcast(Intent(AppWidgetManager.ACTION_APPWIDGET_UPDATE).setComponent(cn).putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids))
      } catch (_: Exception) {
        // That widget is not in this version.
      }
    }
  }
}

