// What the native widgets draw, read from the JSON the app and the server
// write (see Store.kt), plus the same "show the tick before the server
// confirms it" rules as the app (src/lib/local.ts and src/lib/outbox.ts).
package com.lizen.tracker.nativewidget

import android.graphics.Color
import org.json.JSONArray
import org.json.JSONObject

internal data class Occ(
  val id: String,
  val taskId: String,
  val userId: String,
  val date: String,
  val status: String,
  val progress: Double,
  val target: Double,
  val unit: String,
  val taskName: String,
  val time: String?,
) {
  val key get() = "$taskId|$date"

  companion object {
    fun parse(o: JSONObject) = Occ(
      id = o.optString("_id"),
      taskId = o.optString("taskId"),
      userId = o.optString("userId"),
      date = o.optString("date"),
      status = o.optString("status", "pending"),
      progress = o.optDouble("progress", 0.0).let { if (it.isNaN()) 0.0 else it },
      target = o.optDouble("target", 1.0).let { if (it.isNaN()) 1.0 else it },
      unit = o.optString("unit", ""),
      taskName = o.optString("taskName", ""),
      time = o.optString("time", "").ifEmpty { null },
    )
  }
}

internal data class Member(
  val userId: String,
  val name: String,
  val done: Int,
  val total: Int,
  val items: List<Occ>,
  val yesterday: List<Occ>,
  val weeklyXp: Int,
)

internal class Goal(val name: String, val current: Double, val target: Double, val percent: Double)

internal class Deadline(val name: String, val daysLeft: Int)

internal class Day(val date: String, val states: Map<String, String>)

internal data class Board(
  val today: String,
  val daysLeftInWeek: Int,
  val startXp: Int,
  val closeHour: Int,
  val members: List<Member>,
  val sharedStreak: Int,
  val goal: Goal?,
  val deadline: Deadline?,
  val weekDays: List<Day>,
) {
  companion object {
    fun parse(b: JSONObject): Board {
      val rules = b.optJSONObject("rules")
      return Board(
        today = b.optString("today"),
        daysLeftInWeek = b.optInt("daysLeftInWeek"),
        startXp = rules?.optInt("startXp", 100)?.takeIf { it > 0 } ?: 100,
        closeHour = rules?.optInt("closeHour", 6) ?: 6,
        members = b.optJSONArray("members").objects().map { m ->
          Member(
            userId = m.optString("userId"),
            name = m.optString("name"),
            done = m.optInt("done"),
            total = m.optInt("total"),
            items = m.optJSONArray("items").objects().map(Occ::parse),
            yesterday = m.optJSONArray("yesterdayPending").objects().map(Occ::parse),
            weeklyXp = m.optInt("weeklyXp"),
          )
        },
        sharedStreak = b.optInt("sharedStreak"),
        goal = b.optJSONArray("goals").objects().firstOrNull()?.let {
          Goal(it.optString("name"), it.optDouble("current", 0.0), it.optDouble("target", 0.0), it.optDouble("percent", 0.0))
        },
        deadline = b.optJSONArray("deadlines").objects().firstOrNull()?.let { Deadline(it.optString("name"), it.optInt("daysLeft")) },
        weekDays = b.optJSONArray("weekDays").objects().map { d ->
          val states = mutableMapOf<String, String>()
          d.optJSONObject("members")?.let { ms -> ms.keys().forEach { k -> states[k] = ms.optJSONObject(k)?.optString("state") ?: "none" } }
          Day(d.optString("date"), states)
        },
      )
    }
  }
}

/** A tick saved on the phone that the server has not confirmed yet. */
internal data class Mark(val taskId: String, val date: String, val action: String, val amount: Double?, val at: Long) {
  val key get() = "$at|$taskId|$date|$action|${amount ?: ""}"

  fun toJson(): JSONObject = JSONObject().apply {
    put("taskId", taskId)
    put("date", date)
    put("action", action)
    if (amount != null) put("amount", amount)
    put("at", at)
  }

  companion object {
    fun parse(o: JSONObject) = Mark(
      taskId = o.optString("taskId"),
      date = o.optString("date"),
      action = o.optString("action"),
      amount = if (o.has("amount") && !o.isNull("amount")) o.optDouble("amount") else null,
      at = o.optLong("at"),
    )

    fun list(json: String?): List<Mark> = try {
      if (json.isNullOrBlank()) emptyList() else JSONArray(json).objects().map(::parse)
    } catch (_: Exception) {
      emptyList()
    }

    fun toJson(list: List<Mark>) = JSONArray().apply { list.forEach { put(it.toJson()) } }.toString()
  }
}

/** One set of widget colors (light or dark), made by the app from the Widgets settings (src/widgets/look.ts). */
internal class Look(
  val dark: Boolean,
  val bgFrom: Int,
  val bgTo: Int,
  val border: Int,
  val text: Int,
  val sub: Int,
  val faint: Int,
  val track: Int,
  val accent: Int,
  val accentSoft: Int,
  val onAccent: Int,
  val partner: Int,
  val danger: Int,
  val warn: Int,
  val good: Int,
  val state: Map<String, Int>,
  val shadow: Boolean,
) {
  /** An open checkbox's outline (components.tsx TaskRow). */
  val todo get() = if (dark) 0xFF8C8A86.toInt() else 0xFFA5A39F.toInt()

  companion object {
    private fun color(o: JSONObject, name: String, fallback: Int) = try {
      Color.parseColor(o.optString(name))
    } catch (_: Exception) {
      fallback
    }

    fun parse(o: JSONObject, darkFallback: Boolean): Look {
      val dark = o.optBoolean("dark", darkFallback)
      val text = color(o, "text", if (dark) Color.WHITE else Color.BLACK)
      val sub = color(o, "sub", Color.GRAY)
      val states = mutableMapOf<String, Int>()
      o.optJSONObject("state")?.let { s -> s.keys().forEach { k -> states[k] = color(s, k, sub) } }
      return Look(
        dark = dark,
        bgFrom = color(o, "bgFrom", if (dark) 0xCC141416.toInt() else 0xCCFFFFFF.toInt()),
        bgTo = color(o, "bgTo", if (dark) 0xCC141416.toInt() else 0xCCFFFFFF.toInt()),
        border = color(o, "border", 0x1AFFFFFF),
        text = text,
        sub = sub,
        faint = color(o, "faint", 0x1A808080),
        track = color(o, "track", 0x26808080),
        accent = color(o, "accent", 0xFF3B6FE0.toInt()),
        accentSoft = color(o, "accentSoft", 0x243B6FE0),
        onAccent = color(o, "onAccent", Color.WHITE),
        partner = color(o, "partner", 0xFF2F9E6A.toInt()),
        danger = color(o, "danger", 0xFFD9483B.toInt()),
        warn = color(o, "warn", 0xFFE2A33B.toInt()),
        good = color(o, "good", 0xFF2F9E6A.toInt()),
        state = states,
        shadow = o.optBoolean("shadow", false),
      )
    }
  }
}

/** What the app hands the widgets: who is logged in, where the server is, and the look. */
internal class Config(
  val loggedIn: Boolean,
  val serverUrl: String,
  val token: String,
  val meId: String,
  val theme: String,
  val showCompleted: Boolean,
  val textScale: Float,
  val light: Look,
  val dark: Look,
  /** Ticks made in the app that it has not sent yet: drawn on top, like the app does. */
  val appPending: List<Mark>,
) {
  companion object {
    fun parse(json: String): Config? = try {
      val o = JSONObject(json)
      val looks = o.optJSONObject("looks") ?: JSONObject()
      Config(
        loggedIn = o.optBoolean("loggedIn"),
        serverUrl = o.optString("serverUrl").trimEnd('/'),
        token = o.optString("token"),
        meId = o.optString("meId"),
        theme = o.optString("theme", "system"),
        showCompleted = o.optBoolean("showCompleted", true),
        textScale = o.optDouble("textScale", 1.0).toFloat().coerceIn(0.7f, 1.4f),
        light = Look.parse(looks.optJSONObject("l") ?: JSONObject(), false),
        dark = Look.parse(looks.optJSONObject("d") ?: JSONObject(), true),
        appPending = Mark.list(o.optJSONArray("appPending")?.toString()),
      )
    } catch (_: Exception) {
      null
    }
  }
}

internal fun JSONArray?.objects(): List<JSONObject> {
  if (this == null) return emptyList()
  return (0 until length()).mapNotNull { optJSONObject(it) }
}

// ---------- the same rules as the app ----------

internal object Rules {
  /** What a tap on one of your own items does (api.ts tapAction). */
  fun tapAction(o: Occ) = when {
    o.status == "done" -> "undo"
    o.target > 1 -> "progress"
    else -> "done"
  }

  /** local.ts applyLocally. */
  fun apply(o: Occ, action: String, amount: Double?): Occ = when (action) {
    "done" -> o.copy(status = "done", progress = maxOf(o.progress, o.target))
    "undo" -> o.copy(status = "pending", progress = 0.0)
    "missed" -> o.copy(status = "missed")
    "excused" -> o.copy(status = "excused")
    "progress" -> {
      val p = maxOf(0.0, o.progress + (amount ?: 1.0))
      o.copy(progress = p, status = if (p >= o.target) "done" else "pending")
    }
    else -> o
  }

  /** outbox.ts applyOutbox: the board as it will be once the server has every waiting tick. */
  fun applyMarks(board: Board, meId: String, marks: List<Mark>): Board {
    if (marks.isEmpty()) return board
    val byItem = marks.groupBy { "${it.taskId}|${it.date}" }
    fun fix(list: List<Occ>) = list.map { o ->
      if (o.userId != meId) o else byItem[o.key]?.fold(o) { acc, m -> apply(acc, m.action, m.amount) } ?: o
    }
    return board.copy(members = board.members.map { m ->
      if (m.userId != meId) m else {
        val items = fix(m.items)
        m.copy(items = items, yesterday = fix(m.yesterday), done = items.count { it.status == "done" })
      }
    })
  }

  private val inverse = mapOf("done" to "undo", "undo" to "done")

  /** outbox.ts enqueue: a tick and an untick of the same item that were not sent yet cancel out. */
  fun enqueue(list: MutableList<Mark>, m: Mark, inFlight: Set<String>) {
    val last = list.lastOrNull { it.taskId == m.taskId && it.date == m.date }
    if (last != null && inverse[last.action] == m.action && last.key !in inFlight) list.removeAt(list.lastIndexOf(last)) else list.add(m)
  }
}
