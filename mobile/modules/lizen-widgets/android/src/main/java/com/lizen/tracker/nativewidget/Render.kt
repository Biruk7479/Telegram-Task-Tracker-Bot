// Draws the native widgets, "My today", "Everything" and "One task", straight
// into Android's widget views: plain text, tinted shapes and a scrolling list,
// no pictures (except One task's streak graph, when it is made larger). That is what makes a tick show at once: there is nothing to paint
// and save first, as the old JavaScript widgets had to.
//
// The design follows src/widgets/components.tsx (TodayWidget, BoardWidget).
// Text sizes scale with the Widgets screen's text size and, on narrow
// widgets, with the width, so a widget squeezed into two columns does not get
// huge text.
package com.lizen.tracker.nativewidget

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.net.Uri
import android.text.SpannableString
import android.text.Spanned
import android.text.style.TypefaceSpan
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale
import java.util.TimeZone
import kotlin.math.floor
import kotlin.math.roundToInt

internal object Render {
  const val TODAY = "com.lizen.tracker.widget.Today"
  const val BOARD = "com.lizen.tracker.widget.Board"
  const val HABIT = "com.lizen.tracker.widget.Habit"

  fun ids(ctx: Context, cls: String): IntArray = try {
    AppWidgetManager.getInstance(ctx).getAppWidgetIds(ComponentName(ctx.packageName, cls))
  } catch (_: Exception) {
    IntArray(0)
  }

  /**
   * Redraws every placed native widget from the saved files. Call on Work.fast only.
   * `tapped` is the one-task widget that was just touched: it goes first.
   */
  fun all(ctx: Context, refreshing: Boolean = false, tapped: Int = 0) {
    val mgr = AppWidgetManager.getInstance(ctx)
    val snap = Store.snapshot(ctx)
    val habitIds = ids(ctx, HABIT)
    if (tapped in habitIds) habits(ctx, mgr, snap, intArrayOf(tapped))
    val todayIds = ids(ctx, TODAY)
    for (id in todayIds) {
      try {
        mgr.updateAppWidget(id, today(ctx, mgr, id, snap, refreshing))
      } catch (e: Exception) {
        Store.log(ctx, "Could not draw My today: ${e.message}")
      }
    }
    // The task list is filled by TodayListService, which reads the same files.
    if (todayIds.isNotEmpty()) {
      mgr.notifyAppWidgetViewDataChanged(todayIds, R.id.lz_t_list_l)
      mgr.notifyAppWidgetViewDataChanged(todayIds, R.id.lz_t_list_d)
    }
    for (id in ids(ctx, BOARD)) {
      try {
        mgr.updateAppWidget(id, board(ctx, mgr, id, snap, refreshing))
      } catch (e: Exception) {
        Store.log(ctx, "Could not draw Everything: ${e.message}")
      }
    }
    habits(ctx, mgr, snap, habitIds.filter { it != tapped }.toIntArray())
    Timer.schedule(ctx, snap)
  }

  /** Only the one-task widgets. */
  fun habits(ctx: Context) = habits(ctx, AppWidgetManager.getInstance(ctx), Store.snapshot(ctx), ids(ctx, HABIT))

  private fun habits(ctx: Context, mgr: AppWidgetManager, snap: Snapshot, ids: IntArray) {
    if (ids.isEmpty()) return
    val report = Habits.report(ctx)
    for (id in ids) {
      try {
        mgr.updateAppWidget(id, habit(ctx, mgr, id, snap, report))
      } catch (e: Exception) {
        Store.log(ctx, "Could not draw One task: ${e.message}")
      }
    }
  }

  // ---------- sizes and looks ----------

  /** The widget's size in dp, as the launcher reports it for the current orientation. */
  fun sizeDp(ctx: Context, mgr: AppWidgetManager, id: Int, w: Int, h: Int): Pair<Int, Int> {
    val o = try { mgr.getAppWidgetOptions(id) } catch (_: Exception) { null } ?: return w to h
    val portrait = ctx.resources.configuration.orientation != Configuration.ORIENTATION_LANDSCAPE
    val width = o.getInt(if (portrait) AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH else AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH)
    val height = o.getInt(if (portrait) AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT else AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT)
    return (if (width > 0) width else w) to (if (height > 0) height else h)
  }

  /** Text scale: the chosen text size, made smaller on widgets narrower than `full` dp. */
  fun scale(config: Config?, widthDp: Int, full: Float) =
    (config?.textScale ?: 1f) * (widthDp / full).coerceIn(0.82f, 1f)

  fun shadow(config: Config?) = config != null && (config.light.shadow || config.dark.shadow)

  private val fallbackLight by lazy { Look.parse(org.json.JSONObject(), false) }
  private val fallbackDark by lazy { Look.parse(org.json.JSONObject(), true) }

  fun look(config: Config?, variant: Char) = when {
    config == null -> if (variant == 'd') fallbackDark else fallbackLight
    variant == 'd' -> config.dark
    else -> config.light
  }

  /** "light" or "dark" draws one copy; "system" draws both and Android shows the one that matches the phone. */
  private fun variants(theme: String) = when (theme) {
    "light" -> listOf('l')
    "dark" -> listOf('d')
    else -> listOf('l', 'd')
  }

  private fun todayLayout(theme: String, shadow: Boolean) = when (theme) {
    "light" -> if (shadow) R.layout.lz_today_light_s else R.layout.lz_today_light
    "dark" -> if (shadow) R.layout.lz_today_dark_s else R.layout.lz_today_dark
    else -> if (shadow) R.layout.lz_today_s else R.layout.lz_today
  }

  private fun boardLayout(theme: String, shadow: Boolean) = when (theme) {
    "light" -> if (shadow) R.layout.lz_board_light_s else R.layout.lz_board_light
    "dark" -> if (shadow) R.layout.lz_board_dark_s else R.layout.lz_board_dark
    else -> if (shadow) R.layout.lz_board_s else R.layout.lz_board
  }

  private fun habitLayout(theme: String, shadow: Boolean) = when (theme) {
    "light" -> if (shadow) R.layout.lz_habit_light_s else R.layout.lz_habit_light
    "dark" -> if (shadow) R.layout.lz_habit_dark_s else R.layout.lz_habit_dark
    else -> if (shadow) R.layout.lz_habit_s else R.layout.lz_habit
  }

  // ---------- small helpers ----------

  private const val OPAQUE = 0xFF000000.toInt()

  fun RemoteViews.text(id: Int, value: CharSequence, color: Int, sizeDp: Float) {
    setTextViewText(id, value)
    setTextColor(id, color)
    setTextViewTextSize(id, TypedValue.COMPLEX_UNIT_DIP, sizeDp)
  }

  /** Colors a white shape: the color without its alpha, then the alpha on the image. */
  fun RemoteViews.tint(id: Int, argb: Int) {
    setInt(id, "setColorFilter", argb or OPAQUE)
    setInt(id, "setImageAlpha", Color.alpha(argb))
  }

  fun RemoteViews.show(id: Int, visible: Boolean) = setViewVisibility(id, if (visible) View.VISIBLE else View.GONE)

  /** A bar: the track, and the fill cut to `fraction` of its width. */
  private fun RemoteViews.bar(track: Int, fill: Int, fraction: Double, color: Int, trackColor: Int) {
    tint(track, trackColor)
    tint(fill, color)
    val f = fraction.coerceIn(0.0, 1.0)
    setInt(fill, "setImageLevel", if (f <= 0) 0 else maxOf(400, (f * 10000).roundToInt()))
  }

  // The card: a fill in the end color, the start color fading over it from the
  // top-left corner, and a thin border, so a see-through card keeps the same
  // strength as before.
  private fun RemoteViews.card(bg: Int, top: Int, border: Int, look: Look) {
    tint(bg, look.bgTo)
    val aFrom = Color.alpha(look.bgFrom) / 255f
    val aTo = Color.alpha(look.bgTo) / 255f
    val sameColor = (look.bgFrom or OPAQUE) == (look.bgTo or OPAQUE)
    val k = when {
      !sameColor -> 0.6f * aFrom
      aTo >= 0.999f -> 0f
      else -> ((aFrom - aTo) / (1 - aTo)).coerceIn(0f, 1f)
    }
    setInt(top, "setColorFilter", look.bgFrom or OPAQUE)
    setInt(top, "setImageAlpha", (k * 255).roundToInt())
    tint(border, look.border)
  }

  private fun medium(text: String): CharSequence =
    SpannableString(text).apply { setSpan(TypefaceSpan("sans-serif-medium"), 0, length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE) }

  private val WEEKDAY = SimpleDateFormat("EEE, MMM d", Locale.US).apply { timeZone = TimeZone.getTimeZone("UTC") }
  private val DAY_KEY = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { timeZone = TimeZone.getTimeZone("UTC") }

  fun dateLabel(day: String): String = try {
    synchronized(WEEKDAY) { WEEKDAY.format(DAY_KEY.parse(day)!!) }
  } catch (_: Exception) {
    day
  }

  // A day runs from closeHour (06:00) to closeHour, like the server's.
  fun minutesSinceDayStart(hhmm: String, closeHour: Int): Int {
    val parts = hhmm.split(":")
    val h = parts.getOrNull(0)?.toIntOrNull() ?: 0
    val m = parts.getOrNull(1)?.toIntOrNull() ?: 0
    return ((h * 60 + m - closeHour * 60) % 1440 + 1440) % 1440
  }

  fun nowSinceDayStart(closeHour: Int): Int {
    val c = Calendar.getInstance()
    return ((c.get(Calendar.HOUR_OF_DAY) * 60 + c.get(Calendar.MINUTE) - closeHour * 60) % 1440 + 1440) % 1440
  }

  fun isOverdue(o: Occ, board: Board) = o.status == "pending" &&
    (o.date < board.today || (o.time != null && o.date == board.today &&
      minutesSinceDayStart(o.time, board.closeHour) < nowSinceDayStart(board.closeHour)))

  private fun statusLine(snap: Snapshot, refreshing: Boolean) = when {
    snap.pending > 0 -> "Saving ${snap.pending} tick${if (snap.pending == 1) "" else "s"}…"
    refreshing -> "Refreshing…"
    snap.status.offline -> "Offline · showing saved"
    else -> null
  }

  /** The message shown instead of the widget, or null when there is something to draw. */
  private fun notice(snap: Snapshot): Pair<String, String>? {
    val config = snap.config
    return when {
      config == null -> "Lizen" to "Open the app once to set up this widget"
      !config.loggedIn -> "Lizen" to "Open the app to log in"
      snap.status.loginExpired -> "Lizen" to "Open the app to log in again"
      snap.board == null || snap.board.members.none { it.userId == config.meId } -> "Loading…" to ""
      else -> null
    }
  }

  private fun number(n: Double) = if (n == floor(n) && n < 1e9) n.toLong().toString() else "%.1f".format(Locale.US, n)

  private fun short(n: Double) = if (kotlin.math.abs(n) >= 1000) "${number((n / 100).roundToInt() / 10.0)}k" else number(n)

  // ---------- My today ----------

  private fun today(ctx: Context, mgr: AppWidgetManager, id: Int, snap: Snapshot, refreshing: Boolean): RemoteViews {
    val config = snap.config
    val theme = config?.theme ?: "system"
    val rv = RemoteViews(ctx.packageName, todayLayout(theme, shadow(config)))
    val (w, h) = sizeDp(ctx, mgr, id, 320, 250)
    val s = scale(config, w, 300f)
    for (v in variants(theme)) drawToday(ctx, rv, if (v == 'l') TodayIds.L else TodayIds.D, look(config, v), snap, id, v, w, h, s, refreshing)
    return rv
  }

  private fun drawToday(
    ctx: Context, rv: RemoteViews, ids: TodayIds, look: Look, snap: Snapshot,
    widgetId: Int, v: Char, widthDp: Int, heightDp: Int, s: Float, refreshing: Boolean,
  ) {
    rv.card(ids.bg, ids.bgtop, ids.border, look)
    rv.show(ids.party, Burst.now()?.wholeDay == true)
    val open = Intents.openApp(ctx)
    val notice = notice(snap)
    rv.show(ids.content, notice == null)
    rv.show(ids.notice, notice != null)
    if (notice != null) {
      rv.text(ids.noticetitle, notice.first, look.text, 16 * s)
      rv.text(ids.noticebody, notice.second, look.sub, 13 * s)
      rv.show(ids.noticebody, notice.second.isNotEmpty())
      rv.setOnClickPendingIntent(ids.notice, open)
      return
    }
    val config = snap.config!!
    val board = snap.board!!
    val me = board.members.first { it.userId == config.meId }

    rv.text(ids.title, "Today", look.text, 18 * s)
    val compact = heightDp < 150
    rv.show(ids.sub, !compact)
    if (!compact) rv.text(ids.sub, statusLine(snap, refreshing) ?: dateLabel(board.today), look.sub, 12.5f * s)
    rv.tint(ids.chipbg, look.accentSoft)
    rv.text(ids.chiptext, "${me.done}/${me.total}", look.accent, 12.5f * s)
    header(ctx, rv, look, ids.refreshicon, ids.adddisc, ids.addplus, ids.refresh, ids.add)
    // Two columns wide there is no room for the title next to four buttons;
    // a tick syncs by itself, so the refresh button goes first.
    rv.show(ids.refresh, widthDp >= 230)
    rv.bar(ids.track, ids.fill, if (me.total > 0) me.done.toDouble() / me.total else 0.0, look.accent, look.track)

    val list = Lists.mine(board, config.meId, config.showCompleted)
    rv.show(ids.list, list.isNotEmpty())
    rv.show(ids.empty, list.isEmpty())
    if (list.isEmpty()) {
      val allDone = me.total > 0 && me.done == me.total
      rv.text(ids.emptytitle, if (allDone) "All done 🎉" else "Nothing today", look.text, 15 * s)
      rv.text(ids.emptybody, if (allDone) "Nice work — see you tomorrow" else "Tap + to add a task", look.sub, 12.5f * s)
    }
    // Each copy and each widget gets its own list connection (the data URI
    // tells them apart), so the light and dark lists never share rows.
    val adapter = Intent(ctx, TodayListService::class.java)
      .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId)
      .putExtra(TodayListService.VARIANT, v.toString())
      .setData(Uri.parse("lizen://today/$widgetId/$v"))
    @Suppress("DEPRECATION")
    rv.setRemoteAdapter(ids.list, adapter)
    rv.setPendingIntentTemplate(ids.list, Intents.tickTemplate(ctx))
    rv.setOnClickPendingIntent(ids.content, open)
  }

  private fun header(ctx: Context, rv: RemoteViews, look: Look, refreshIcon: Int, addDisc: Int, addPlus: Int, refresh: Int, add: Int) {
    rv.tint(refreshIcon, look.sub)
    rv.tint(addDisc, look.accent)
    rv.tint(addPlus, look.onAccent)
    rv.setOnClickPendingIntent(refresh, Intents.refresh(ctx))
    rv.setOnClickPendingIntent(add, Intents.addTask(ctx))
  }

  // ---------- Everything ----------

  private fun board(ctx: Context, mgr: AppWidgetManager, id: Int, snap: Snapshot, refreshing: Boolean): RemoteViews {
    val config = snap.config
    val theme = config?.theme ?: "system"
    val rv = RemoteViews(ctx.packageName, boardLayout(theme, shadow(config)))
    val (w, h) = sizeDp(ctx, mgr, id, 320, 440)
    val s = scale(config, w, 320f)
    for (v in variants(theme)) drawBoard(ctx, rv, if (v == 'l') BoardIds.L else BoardIds.D, look(config, v), snap, id, h, s, refreshing)
    return rv
  }

  private const val DAY_LETTERS = "MTWTFSS"

  private fun drawBoard(
    ctx: Context, rv: RemoteViews, ids: BoardIds, look: Look, snap: Snapshot,
    widgetId: Int, heightDp: Int, s: Float, refreshing: Boolean,
  ) {
    rv.card(ids.bg, ids.bgtop, ids.border, look)
    rv.show(ids.party, Burst.now()?.wholeDay == true)
    val open = Intents.openApp(ctx)
    val notice = notice(snap)
    rv.show(ids.content, notice == null)
    rv.show(ids.notice, notice != null)
    if (notice != null) {
      rv.text(ids.noticetitle, notice.first, look.text, 16 * s)
      rv.text(ids.noticebody, notice.second, look.sub, 13 * s)
      rv.show(ids.noticebody, notice.second.isNotEmpty())
      rv.setOnClickPendingIntent(ids.notice, open)
      return
    }
    val config = snap.config!!
    val board = snap.board!!
    val me = board.members.first { it.userId == config.meId }
    val partner = board.members.firstOrNull { it.userId != config.meId }
    val shadow = shadow(config)

    rv.text(ids.title, "Lizen", look.text, 18 * s)
    rv.text(ids.sub, statusLine(snap, refreshing) ?: "${dateLabel(board.today)} · ${board.daysLeftInWeek}d left in the week", look.sub, 12.5f * s)
    header(ctx, rv, look, ids.refreshicon, ids.adddisc, ids.addplus, ids.refresh, ids.add)

    val showWeek = heightDp >= 320
    val showFooter = heightDp >= 420
    // Room for task rows: the height minus everything above and below them.
    val rowH = 15 + 32 * s
    val fixed = 26 + maxOf(34f, 36 * s + 1) + (18 + 17 * s) + 10 + (15 * s + 2) +
      (if (showWeek) 30 + 13 * s else 0f) + (if (showFooter) 18 + 15 * s else 0f)
    val rows = maxOf(1, floor((heightDp - fixed) / rowH).toInt())

    // Left is always you, right your partner (scores and lists in the same order).
    val columns = listOf(
      Column(me, look.accent, "You", "Today", true, ids.name0, ids.pts0, ids.track0, ids.fill0, ids.label0, ids.rows0, ids.more0),
      Column(partner, look.partner, partner?.name ?: "", partner?.name ?: "", false, ids.name1, ids.pts1, ids.track1, ids.fill1, ids.label1, ids.rows1, ids.more1),
    )
    for (c in columns) {
      val m = c.member
      rv.removeAllViews(c.rows)
      if (m == null) {
        listOf(c.name, c.pts, c.track, c.fill, c.label, c.more).forEach { rv.show(it, false) }
        continue
      }
      listOf(c.name, c.pts, c.track, c.fill, c.label).forEach { rv.show(it, true) }
      rv.text(c.name, c.title, c.color, 14 * s)
      rv.text(c.pts, "${m.weeklyXp} pts", look.text, 14 * s)
      rv.bar(c.track, c.fill, maxOf(0, m.weeklyXp).toDouble() / board.startXp, c.color, look.track)
      rv.text(c.label, "${c.listName} · ${m.done}/${m.total}", look.sub, 12.5f * s)

      val list = if (c.mine) Lists.mine(board, config.meId, config.showCompleted) else Lists.visible(Lists.sorted(m.items), config.showCompleted)
      val shown = list.take(if (list.size > rows) maxOf(1, rows - 1) else rows)
      val hidden = list.size - shown.size
      shown.forEachIndexed { i, o ->
        val row = Rows.view(ctx, o, look, s, board, c.mine, c.color, i < shown.size - 1 || hidden > 0, shadow)
        row.setOnClickPendingIntent(R.id.lz_r_root, if (c.mine && o.status != "void") Intents.tick(ctx, o.taskId, o.date) else open)
        rv.addView(c.rows, row)
      }
      rv.show(c.more, list.isEmpty() || hidden > 0)
      when {
        list.isEmpty() -> rv.text(c.more, "Nothing scheduled", look.sub, 13 * s)
        hidden > 0 -> rv.text(c.more, "+$hidden more — tap to open", look.sub, 12 * s)
      }
    }

    rv.show(ids.week, showWeek)
    if (showWeek) {
      val a = board.members.getOrNull(0)?.userId
      val b = board.members.getOrNull(1)?.userId
      val cells = listOf(
        listOf(ids.ca0, ids.cb0, ids.cr0, ids.cd0), listOf(ids.ca1, ids.cb1, ids.cr1, ids.cd1),
        listOf(ids.ca2, ids.cb2, ids.cr2, ids.cd2), listOf(ids.ca3, ids.cb3, ids.cr3, ids.cd3),
        listOf(ids.ca4, ids.cb4, ids.cr4, ids.cd4), listOf(ids.ca5, ids.cb5, ids.cr5, ids.cd5),
        listOf(ids.ca6, ids.cb6, ids.cr6, ids.cd6),
      )
      val none = look.state["none"] ?: look.track
      cells.forEachIndexed { i, (ca, cb, cr, cd) ->
        val day = board.weekDays.getOrNull(i)
        listOf(ca, cb, cd).forEach { rv.show(it, day != null) }
        rv.show(cr, day != null && day.date == board.today)
        if (day != null) {
          rv.tint(ca, a?.let { day.states[it] }?.let { look.state[it] } ?: none)
          rv.tint(cb, b?.let { day.states[it] }?.let { look.state[it] } ?: none)
          rv.tint(cr, look.text)
          rv.text(cd, DAY_LETTERS[i].toString(), look.sub, 11 * s)
        }
      }
      rv.tint(ids.flame, if (board.sharedStreak > 0) look.warn else look.sub)
      rv.text(ids.streak, "${board.sharedStreak} together", look.sub, 12.5f * s)
    }

    rv.show(ids.footer, showFooter)
    if (showFooter) {
      val goal = board.goal
      rv.show(ids.goal, goal != null)
      if (goal != null) {
        rv.text(ids.goalname, "💰 ${goal.name.ifEmpty { "Savings" }}", look.sub, 12.5f * s)
        rv.text(ids.goalval, "${short(goal.current)} / ${short(goal.target)}", look.text, 12.5f * s)
        rv.bar(ids.goaltrack, ids.goalfill, goal.percent / 100, look.good, look.track)
      }
      val next = board.deadline
      rv.text(
        ids.deadline,
        if (next != null) "📅 ${next.name} · ${if (next.daysLeft == 0) "today" else "${next.daysLeft}d"}" else "No deadlines soon",
        if (next != null && next.daysLeft <= 2) look.danger else look.sub,
        12.5f * s,
      )
    }
    rv.setOnClickPendingIntent(ids.content, open)
  }

  private class Column(
    val member: Member?, val color: Int, val title: String, val listName: String, val mine: Boolean,
    val name: Int, val pts: Int, val track: Int, val fill: Int, val label: Int, val rows: Int, val more: Int,
  )

  // ---------- One task ----------

  private const val FIRE = 0xFFF0812B.toInt()
  private const val WIDE = 130
  private val DAY_NAMES = listOf("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")

  private fun habit(ctx: Context, mgr: AppWidgetManager, id: Int, snap: Snapshot, report: HabitReport?): RemoteViews {
    val config = snap.config
    val theme = config?.theme ?: "system"
    val rv = RemoteViews(ctx.packageName, habitLayout(theme, shadow(config)))
    val (w, h) = sizeDp(ctx, mgr, id, 70, 80)
    val choice = Habits.choice(ctx, id) ?: Habits.adoptExpected(ctx, id)
    val view = choice?.let { Habits.view(snap, report, it) }
    for (v in variants(theme)) drawHabit(ctx, rv, if (v == 'l') HabitIds.L else HabitIds.D, look(config, v), snap, id, w, h, choice, view, report != null)
    return rv
  }

  private fun drawHabit(
    ctx: Context, rv: RemoteViews, ids: HabitIds, look: Look, snap: Snapshot,
    widgetId: Int, w: Int, h: Int, choice: HabitChoice?, view: HabitView?, known: Boolean,
  ) {
    rv.card(ids.bg, ids.bgtop, ids.border, look)
    val scale = snap.config?.textScale ?: 1f
    val notice = notice(snap) ?: when {
      choice == null -> "One task" to "Tap to choose"
      view == null && known -> choice.name to "Not yours any more. Tap to change"
      view == null -> "Loading…" to ""
      else -> null
    }
    val large = w >= WIDE
    val bursts = listOf(ids.burst0, ids.burst1, ids.burst2)
    // Each shape has its own spot, so the confetti comes out of the circle.
    fun burst(at: Int?) = bursts.forEach { rv.show(it, it == at) }
    rv.show(ids.notice, notice != null)
    if (notice != null) {
      burst(null)
      rv.show(ids.small, false)
      rv.show(ids.large, false)
      val ready = notice(snap) == null
      // A one-by-one square only has room for one short line of it.
      val brief = when {
        large -> notice.first
        !ready && notice.second.isNotEmpty() -> "Open Lizen"
        choice == null -> "Tap to choose"
        view == null && known -> "Choose again"
        else -> notice.first
      }
      rv.text(ids.noticetitle, brief, look.text, (if (large) 12.5f else 11.5f) * scale)
      rv.text(ids.noticebody, notice.second, look.sub, 10.5f * scale)
      rv.show(ids.noticebody, large && notice.second.isNotEmpty() && h >= 60)
      rv.setOnClickPendingIntent(ids.notice, if (ready) Intents.chooseTask(ctx, widgetId) else Intents.openApp(ctx))
      return
    }
    val task = view!!
    val item = task.item
    val bursting = item != null && item.taskId == Burst.now()?.taskId
    val tap = if (item != null) Intents.tick(ctx, item.taskId, item.date, widgetId) else Intents.openHabit(ctx, task.key)
    rv.show(ids.small, !large)
    rv.show(ids.large, large)
    rv.setContentDescription(ids.root, "${task.name}, streak ${task.streak}, ${if (item == null) "not due today" else if (item.status == "done") "done" else "not done yet"}")
    val fire = if (task.streak > 0) FIRE else look.sub

    val px = ctx.resources.displayMetrics.density
    fun pad(id: Int, side: Int, top: Int, bottom: Int) = rv.setViewPadding(id, (side * px).toInt(), (top * px).toInt(), (side * px).toInt(), (bottom * px).toInt())

    if (!large) {
      // Short squares give the room to the circle: smaller text, and no name on the shortest.
      val short = h < 92
      val named = h >= 66
      val twoLines = h >= 108 && task.name.length > 9
      pad(ids.small, if (short) 4 else 5, if (short) 5 else 8, if (short) 4 else 7)
      val nameDp = (if (short || w < 64) 10f else 11f) * scale
      val streakDp = (if (short) 10.5f else 12f) * scale
      val textH = (if (named) 3f + nameDp * 1.18f * (if (twoLines) 2 else 1) else 0f) + 1f + streakDp * 1.18f
      circle(rv, ids.base0, ids.mark0, ids.inside0, look, task, minOf(w - 10f, h - (if (short) 9f else 15f) - textH))
      rv.show(ids.name0, named)
      rv.setInt(ids.name0, "setMaxLines", if (twoLines) 2 else 1)
      rv.text(ids.name0, task.name, look.text, nameDp)
      rv.tint(ids.flame0, fire)
      rv.text(ids.streak0, task.streak.toString(), if (task.streak > 0) look.text else look.sub, streakDp)
      rv.setOnClickPendingIntent(ids.small, tap)
      burst(if (bursting) ids.burst0 else null)
      return
    }

    val side = 12
    val edge = if (h < 76) 5 else 12
    pad(ids.large, side, edge, edge)
    circle(rv, ids.base1, ids.mark1, ids.inside1, look, task, 40f)
    val nameDp = 14f * scale
    val wide = Paint(Paint.ANTI_ALIAS_FLAG).apply { typeface = Typeface.DEFAULT_BOLD; textSize = nameDp }.measureText(task.name)
    val long = wide > w - 2 * side - 50
    // Name and streak line, with one or two lines of name.
    fun top(lines: Int) = maxOf(40f, (nameDp * lines + 12.5f * scale) * 1.18f + 2f)
    val lines = if (long && h >= (if (h - 24 - top(1) - 9 >= 42) 140 else 80)) 2 else 1
    val graphH = (h - 2 * edge - top(lines) - 9).toInt()
    val graph = graphH >= 42
    rv.setInt(ids.name1, "setMaxLines", lines)
    rv.text(ids.name1, task.name, look.text, nameDp)
    rv.tint(ids.flame1, fire)
    val streak = "${task.streak} in a row"
    rv.text(ids.streak1, if (w >= 190 && task.best > 0) "$streak · best ${task.best}" else streak, look.sub, 12.5f * scale)
    rv.show(ids.graph, graph)
    burst(if (!bursting) null else if (graph) ids.burst2 else ids.burst1)
    if (graph) {
      rv.setImageViewBitmap(ids.graph, HabitGraph.draw(ctx, task, look, w - 2 * side, graphH))
      rv.setOnClickPendingIntent(ids.graph, Intents.openHabit(ctx, task.key))
    }
    rv.setOnClickPendingIntent(ids.top, tap)
    rv.setOnClickPendingIntent(ids.large, if (graph) Intents.openHabit(ctx, task.key) else tap)
  }

  /** The tick itself: an accent ring to fill, the filled disc when done, grey with the next day when it is not due. */
  private fun circle(rv: RemoteViews, base: Int, mark: Int, inside: Int, look: Look, task: HabitView, sizeDp: Float) {
    val o = task.item
    var text = ""
    var showMark = false
    when {
      o == null -> {
        rv.setImageViewResource(base, R.drawable.lz_ck_ring)
        rv.tint(base, look.track)
        text = task.next?.let { DAY_NAMES[Habits.weekIndex(Habits.dayNumber(it))] } ?: "–"
      }
      o.status == "done" -> {
        rv.setImageViewResource(base, R.drawable.lz_ck_disc)
        rv.tint(base, look.accent)
        rv.setImageViewResource(mark, R.drawable.lz_ck_tick)
        rv.tint(mark, look.onAccent)
        showMark = true
      }
      o.status == "missed" || o.status == "ignored" -> {
        rv.setImageViewResource(base, R.drawable.lz_ck_missed)
        rv.tint(base, look.danger)
      }
      o.status == "excused" -> {
        rv.setImageViewResource(base, R.drawable.lz_ck_excused)
        rv.tint(base, look.accent)
      }
      o.target > 1 -> {
        rv.setImageViewResource(base, R.drawable.lz_ck_ring)
        rv.tint(base, look.track)
        text = "${number(o.progress)}/${number(o.target)}"
        if (o.progress > 0) {
          rv.setImageViewResource(mark, R.drawable.lz_ck_arcs)
          rv.tint(mark, look.accent)
          rv.setInt(mark, "setImageLevel", kotlin.math.ceil((o.progress / o.target).coerceIn(0.08, 1.0) * 8).toInt().coerceIn(1, 8))
          showMark = true
        }
      }
      else -> {
        rv.setImageViewResource(base, R.drawable.lz_ck_ring)
        rv.tint(base, look.accent)
      }
    }
    rv.show(mark, showMark)
    rv.show(inside, text.isNotEmpty())
    rv.text(inside, text, if (o == null) look.sub else look.text, (sizeDp * if (text.length > 3) 0.24f else 0.29f).coerceIn(9f, 20f))
  }

  // ---------- one task row (My today and Everything) ----------

  object Rows {
    fun view(ctx: Context, o: Occ, look: Look, s: Float, board: Board, mine: Boolean, color: Int, divider: Boolean, shadow: Boolean): RemoteViews {
      val rv = RemoteViews(ctx.packageName, if (shadow) R.layout.lz_row_s else R.layout.lz_row)
      val state = when {
        o.status == "done" -> "done"
        o.status == "missed" || o.status == "ignored" -> "missed"
        o.status == "excused" -> "excused"
        o.target > 1 && o.progress > 0 -> "partial"
        else -> "todo"
      }
      // Every part is set on every draw: Android reuses row views.
      when (state) {
        "done" -> {
          rv.setImageViewResource(R.id.lz_r_base, R.drawable.lz_ck_disc)
          rv.tint(R.id.lz_r_base, color)
          rv.setImageViewResource(R.id.lz_r_mark, R.drawable.lz_ck_tick)
          rv.tint(R.id.lz_r_mark, look.onAccent)
        }
        "partial" -> {
          rv.setImageViewResource(R.id.lz_r_base, R.drawable.lz_ck_ring)
          rv.tint(R.id.lz_r_base, look.track)
          rv.setImageViewResource(R.id.lz_r_mark, R.drawable.lz_ck_arcs)
          rv.tint(R.id.lz_r_mark, color)
          val f = (o.progress / o.target).coerceIn(0.08, 1.0)
          rv.setInt(R.id.lz_r_mark, "setImageLevel", kotlin.math.ceil(f * 8).toInt().coerceIn(1, 8))
        }
        "missed" -> {
          rv.setImageViewResource(R.id.lz_r_base, R.drawable.lz_ck_missed)
          rv.tint(R.id.lz_r_base, look.danger)
        }
        "excused" -> {
          rv.setImageViewResource(R.id.lz_r_base, R.drawable.lz_ck_excused)
          rv.tint(R.id.lz_r_base, color)
        }
        else -> {
          rv.setImageViewResource(R.id.lz_r_base, R.drawable.lz_ck_ring)
          rv.tint(R.id.lz_r_base, look.todo)
        }
      }
      rv.show(R.id.lz_r_mark, state == "done" || state == "partial")

      val resolved = o.status != "pending"
      rv.text(R.id.lz_r_name, if (resolved) o.taskName else medium(o.taskName), if (resolved) look.sub else look.text, 15 * s)

      val overdue = isOverdue(o, board)
      val counter = if (o.target > 1) "${number(o.progress)}/${number(o.target)}${if (o.unit.isNotEmpty()) " ${o.unit}" else ""}" else ""
      val time = if (o.date < board.today) "Yesterday" else o.time ?: ""
      var meta = listOf(time, counter).filter { it.isNotEmpty() }.joinToString(" · ")
      if (overdue && o.date == board.today && meta.isNotEmpty()) meta += " · overdue"
      val metaColor = if (overdue) look.danger else look.sub
      rv.show(R.id.lz_r_metarow, meta.isNotEmpty())
      rv.text(R.id.lz_r_meta, meta, metaColor, 12 * s)
      rv.show(R.id.lz_r_clock, o.time != null && o.date == board.today)
      rv.tint(R.id.lz_r_clock, metaColor)

      rv.show(R.id.lz_r_div, divider)
      rv.setInt(R.id.lz_r_div, "setBackgroundColor", look.faint)
      return rv
    }
  }
}

/** Which tasks each list shows, in what order (components.tsx sortForList, visible). */
internal object Lists {
  fun sorted(list: List<Occ>): List<Occ> = list.sortedWith(
    compareBy<Occ>({ if (it.status == "pending") 0 else 1 }, { it.date }, { it.time ?: "99:99" }),
  )

  fun visible(list: List<Occ>, showCompleted: Boolean) =
    if (showCompleted) list else list.filter { it.status == "pending" || it.status == "missed" || it.status == "ignored" }

  /** Your list: yesterday's open items, then today's. */
  fun mine(board: Board, meId: String, showCompleted: Boolean): List<Occ> {
    val me = board.members.firstOrNull { it.userId == meId } ?: return emptyList()
    return visible(sorted(me.yesterday + me.items), showCompleted)
  }
}
