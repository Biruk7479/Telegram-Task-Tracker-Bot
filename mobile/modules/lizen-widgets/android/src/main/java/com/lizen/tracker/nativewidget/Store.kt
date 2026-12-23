// The widgets' own files, shared by the app process and the widget process:
//
//   config.json  who is logged in, the server, the look (written by the app)
//   board.json   the last board from the server, {fetchedAt, board}
//   outbox.json  ticks made on a widget that the server has not confirmed
//   status.json  how the last sync went (offline, login expired)
//   log.json     a short list of problems, shown on the app's Widgets screen
//
// They live in noBackupFilesDir, which Android never copies to a backup, as
// config.json holds the login token. Every write goes to a temporary file
// that is then renamed over the old one, so a reader never sees half a file.
package com.lizen.tracker.nativewidget

import android.content.Context
import android.os.Process
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

internal class SyncStatus(val offline: Boolean, val loginExpired: Boolean, val at: Long)

/** Everything one draw needs, read once. */
internal class Snapshot(
  val config: Config?,
  /** The board with every waiting tick (the app's and the widget's) applied. */
  val board: Board?,
  val fetchedAt: Long,
  /** Ticks not confirmed by the server yet. */
  val pending: Int,
  val status: SyncStatus,
)

internal object Store {
  /** Guards read-modify-write of the outbox inside one process. */
  val outboxLock = Any()

  private fun dir(ctx: Context) = File(ctx.noBackupFilesDir, "lizen-widgets").apply { mkdirs() }

  fun read(ctx: Context, name: String): String? = try {
    File(dir(ctx), name).takeIf { it.exists() }?.readText()
  } catch (_: Exception) {
    null
  }

  fun write(ctx: Context, name: String, text: String) {
    val d = dir(ctx)
    val tmp = File(d, "$name.${Process.myPid()}.${Thread.currentThread().id}.tmp")
    tmp.writeText(text)
    if (!tmp.renameTo(File(d, name))) {
      tmp.delete()
      throw IllegalStateException("Could not save $name")
    }
  }

  fun delete(ctx: Context, name: String) {
    File(dir(ctx), name).delete()
  }

  // Parsing the board takes a few milliseconds on a slow phone, and one tap
  // reads it several times, so the parsed copy is kept while the file's text
  // stays the same.
  @Volatile private var boardCache: Triple<Int, Board, Long>? = null
  @Volatile private var configCache: Pair<Int, Config>? = null

  fun config(ctx: Context): Config? {
    val text = read(ctx, "config.json") ?: return null
    val key = text.hashCode() * 31 + text.length
    configCache?.let { (k, c) -> if (k == key) return c }
    return Config.parse(text)?.also { configCache = key to it }
  }

  /** The saved board and when it was fetched, as the server sent it. */
  fun board(ctx: Context): Pair<Board, Long>? {
    val text = read(ctx, "board.json") ?: return null
    val key = text.hashCode() * 31 + text.length
    boardCache?.let { (k, b, at) -> if (k == key) return b to at }
    return try {
      val o = JSONObject(text)
      val at = o.optLong("fetchedAt")
      val board = Board.parse(o.getJSONObject("board"))
      boardCache = Triple(key, board, at)
      board to at
    } catch (_: Exception) {
      null
    }
  }

  fun boardFetchedAt(ctx: Context): Long = board(ctx)?.second ?: 0L

  /** Saves a board unless the one already saved is newer. True when saved. */
  fun saveBoard(ctx: Context, boardJson: String, fetchedAt: Long): Boolean = synchronized(this) {
    if (fetchedAt < boardFetchedAt(ctx)) return false
    write(ctx, "board.json", "{\"fetchedAt\":$fetchedAt,\"board\":$boardJson}")
    true
  }

  fun outbox(ctx: Context): List<Mark> = Mark.list(read(ctx, "outbox.json"))

  fun saveOutbox(ctx: Context, list: List<Mark>) = write(ctx, "outbox.json", Mark.toJson(list))

  fun status(ctx: Context): SyncStatus = try {
    val o = JSONObject(read(ctx, "status.json") ?: "{}")
    SyncStatus(o.optBoolean("offline"), o.optBoolean("loginExpired"), o.optLong("at"))
  } catch (_: Exception) {
    SyncStatus(false, false, 0)
  }

  fun saveStatus(ctx: Context, offline: Boolean, loginExpired: Boolean) {
    write(ctx, "status.json", JSONObject().put("offline", offline).put("loginExpired", loginExpired).put("at", System.currentTimeMillis()).toString())
  }

  fun log(ctx: Context, line: String) {
    try {
      val list = try { JSONArray(read(ctx, "log.json") ?: "[]") } catch (_: Exception) { JSONArray() }
      val stamp = SimpleDateFormat("dd MMM, HH:mm", Locale.UK).format(Date())
      val next = JSONArray().put("$stamp · $line")
      for (i in 0 until minOf(list.length(), 19)) next.put(list.optString(i))
      write(ctx, "log.json", next.toString())
    } catch (_: Exception) {
      // Logging must never break a widget.
    }
  }

  fun snapshot(ctx: Context): Snapshot {
    val config = config(ctx)
    val saved = board(ctx)
    val outbox = outbox(ctx)
    val marks = (config?.appPending ?: emptyList()) + outbox
    val board = if (config != null && saved != null) Rules.applyMarks(saved.first, config.meId, marks) else saved?.first
    return Snapshot(config, board, saved?.second ?: 0L, marks.size, status(ctx))
  }
}
