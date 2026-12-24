// The one-task widget's data: which task each placed widget shows, and that
// task's streak. The history comes from the server (GET /api/habits, one
// letter per day, see bot/services/habits.js) and is kept in habits.json;
// today's letter is taken from the board, so a tick counts at once.
package com.lizen.tracker.nativewidget

import android.content.Context
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone

/** The task a widget was set to. The name finds it again if the task was made anew. */
internal class HabitChoice(val taskId: String, val name: String)

internal class HabitHistory(val from: String, val days: String, val next: String?)

internal class Habit(
  val key: String,
  val taskId: String,
  val taskIds: Set<String>,
  val name: String,
  val time: String,
  val people: Map<String, HabitHistory>,
)

internal class HabitReport(val today: String, val fetchedAt: Long, val habits: List<Habit>)

/** Everything the one-task widget draws. */
internal class HabitView(
  val key: String?,
  val name: String,
  /** Today's row, or null when it is not due today. */
  val item: Occ?,
  val from: String,
  /** One letter per day from `from` up to today. */
  val days: String,
  val today: String,
  val streak: Int,
  val best: Int,
  val next: String?,
)

internal object Habits {
  private const val CHOICES = "habit-widgets.json"
  private const val PENDING = "habit-pin.json"
  private const val REPORT = "habits.json"
  private const val PIN_MS = 3 * 60_000L
  private const val FRESH_MS = 30 * 60_000L

  // ---------- which task each widget shows ----------

  private fun choices(ctx: Context) = try {
    JSONObject(Store.read(ctx, CHOICES) ?: "{}")
  } catch (_: Exception) {
    JSONObject()
  }

  private fun parse(o: JSONObject?) = o?.optString("taskId")?.takeIf { it.isNotEmpty() }?.let { HabitChoice(it, o.optString("name")) }

  private fun json(c: HabitChoice) = JSONObject().put("taskId", c.taskId).put("name", c.name)

  fun choice(ctx: Context, widgetId: Int): HabitChoice? = parse(choices(ctx).optJSONObject(widgetId.toString()))

  @Synchronized
  fun choose(ctx: Context, widgetId: Int, choice: HabitChoice) =
    Store.write(ctx, CHOICES, choices(ctx).put(widgetId.toString(), json(choice)).toString())

  @Synchronized
  fun forget(ctx: Context, widgetIds: IntArray) {
    val all = choices(ctx)
    widgetIds.forEach { all.remove(it.toString()) }
    Store.write(ctx, CHOICES, all.toString())
  }

  /** The app asks the launcher for a widget of this task; the next new widget takes it. */
  fun expect(ctx: Context, choice: HabitChoice) =
    Store.write(ctx, PENDING, json(choice).put("at", System.currentTimeMillis()).toString())

  fun expectDone(ctx: Context) = Store.delete(ctx, PENDING)

  /** A new widget with no task yet: the one the app just asked for, if any. */
  fun adoptExpected(ctx: Context, widgetId: Int): HabitChoice? = try {
    val o = Store.read(ctx, PENDING)?.let(::JSONObject)
    val choice = parse(o)
    if (o == null || choice == null || System.currentTimeMillis() - o.optLong("at") > PIN_MS) null else {
      choose(ctx, widgetId, choice)
      expectDone(ctx)
      choice
    }
  } catch (_: Exception) {
    null
  }

  // ---------- the server's report ----------

  @Volatile private var cache: Pair<Int, HabitReport>? = null

  fun report(ctx: Context): HabitReport? {
    val text = Store.read(ctx, REPORT) ?: return null
    val key = text.hashCode() * 31 + text.length
    cache?.let { (k, r) -> if (k == key) return r }
    return try {
      val saved = JSONObject(text)
      val r = saved.getJSONObject("report")
      HabitReport(
        today = r.optString("today"),
        fetchedAt = saved.optLong("fetchedAt"),
        habits = r.optJSONArray("habits").objects().map { h ->
          val people = mutableMapOf<String, HabitHistory>()
          h.optJSONObject("people")?.let { ps ->
            ps.keys().forEach { id ->
              ps.optJSONObject(id)?.let { p ->
                people[id] = HabitHistory(p.optString("from"), p.optString("days"), if (p.isNull("next")) null else p.optString("next"))
              }
            }
          }
          val ids = h.optJSONArray("taskIds")
          Habit(
            key = h.optString("key"),
            taskId = h.optString("taskId"),
            taskIds = (0 until (ids?.length() ?: 0)).map { ids!!.optString(it) }.toSet(),
            name = h.optString("name"),
            time = h.optString("time"),
            people = people,
          )
        },
      ).also { cache = key to it }
    } catch (_: Exception) {
      null
    }
  }

  fun clear(ctx: Context) = Store.delete(ctx, REPORT)

  /** The history only changes with the day or an edited task, so it is not fetched on every tick. */
  fun stale(ctx: Context): Boolean {
    val r = report(ctx) ?: return true
    val today = Store.board(ctx)?.first?.today
    return (today != null && r.today != today) || System.currentTimeMillis() - r.fetchedAt > FRESH_MS
  }

  /** Runs on the caller's thread: only from Sync or the task picker's own thread. */
  fun fetch(ctx: Context): Boolean {
    val config = Store.config(ctx) ?: return false
    if (!config.loggedIn) return false
    val r = Http.call("GET", "${config.serverUrl}/api/habits", config.token, null)
    if (!r.ok) return false
    return try {
      JSONObject(r.body).getJSONArray("habits")
      Store.write(ctx, REPORT, "{\"fetchedAt\":${System.currentTimeMillis()},\"report\":${r.body}}")
      true
    } catch (_: Exception) {
      false
    }
  }

  // ---------- streaks (the same rules as src/lib/habits.ts) ----------

  private val KEY = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { timeZone = TimeZone.getTimeZone("UTC") }
  private const val DAY_MS = 86_400_000L

  /** Days since 1970, so dates can be subtracted. */
  fun dayNumber(key: String): Long = synchronized(KEY) { (KEY.parse(key)?.time ?: 0L) / DAY_MS }

  /** 0 = Monday … 6 = Sunday (1 January 1970 was a Thursday). */
  fun weekIndex(day: Long): Int = (((day + 3) % 7 + 7) % 7).toInt()

  private const val RANK = ".WMEPOD"
  private fun better(a: Char, b: Char) = if (RANK.indexOf(a) >= RANK.indexOf(b)) a else b

  private fun letter(o: Occ) = when (o.status) {
    "done" -> 'D'
    "pending" -> 'O'
    "excused" -> 'E'
    "missed", "ignored" -> if (o.progress > 0) 'P' else 'M'
    else -> '.'
  }

  fun runs(days: String): Pair<Int, Int> {
    var streak = 0
    var best = 0
    for (c in days) {
      if (c == 'D') streak++ else if (c == 'M' || c == 'P') streak = 0
      if (streak > best) best = streak
    }
    return streak to best
  }

  private fun keyOf(name: String) = name.trim().replace(Regex("\\s+"), " ").lowercase()

  /** null: this task is not one of yours (any more). */
  fun view(snap: Snapshot, report: HabitReport?, choice: HabitChoice): HabitView? {
    val board = snap.board ?: return null
    val meId = snap.config?.meId ?: return null
    val me = board.members.firstOrNull { it.userId == meId } ?: return null
    val mine = report?.habits?.filter { it.people.containsKey(meId) }
    val habit = mine?.firstOrNull { choice.taskId in it.taskIds } ?: mine?.firstOrNull { it.key == keyOf(choice.name) }
    val ids = habit?.taskIds ?: setOf(choice.taskId)
    val today = me.items.filter { it.taskId in ids && it.status != "void" }
    val item = today.firstOrNull { it.status == "pending" } ?: today.firstOrNull()
    if (habit == null && item == null) return null

    val history = habit?.people?.get(meId)
    val from = history?.from?.takeIf { it.isNotEmpty() } ?: board.today
    val start = dayNumber(from)
    val length = (dayNumber(board.today) - start + 1).coerceIn(1, 4000).toInt()
    val days = CharArray(length) { history?.days?.getOrNull(it) ?: '.' }
    for ((date, list) in (me.yesterday + me.items).filter { it.taskId in ids }.groupBy { it.date }) {
      val i = (dayNumber(date) - start).toInt()
      if (i in days.indices) days[i] = list.map(::letter).reduce(::better)
    }
    val text = String(days)
    val (streak, best) = runs(text)
    return HabitView(habit?.key, habit?.name ?: item!!.taskName, item, from, text, board.today, streak, best, history?.next)
  }
}
