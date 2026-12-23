// Sends the widget's waiting ticks to the server, then fetches a fresh board.
// The same rules as the app (src/lib/outbox.ts flushOutbox): oldest first,
// stop at the first network failure (the rest waits for the next try), and
// drop a tick the server refuses for good so it never blocks the others.
// Only one sync runs at a time; a tap during a sync gets one more round.
package com.lizen.tracker.nativewidget

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.SocketTimeoutException
import java.net.URL
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.Future
import java.util.concurrent.TimeUnit

internal object Sync {
  /** Ticks being sent right now: an untick can no longer cancel them out. */
  val inFlight: MutableSet<String> = ConcurrentHashMap.newKeySet()

  private val exec = Executors.newSingleThreadExecutor { r -> Thread(r, "lizen-sync") }
  private var current: Future<*>? = null
  private var again = false

  fun kick(context: Context): Future<*> {
    val ctx = context.applicationContext
    synchronized(this) {
      again = true
      return current ?: exec.submit { loop(ctx) }.also { current = it }
    }
  }

  private fun loop(ctx: Context) {
    while (true) {
      synchronized(this) {
        if (!again) {
          current = null
          return
        }
        again = false
      }
      try {
        once(ctx)
      } catch (e: Exception) {
        Store.log(ctx, "Sync failed: ${e.message}")
      }
    }
  }

  private fun redraw(ctx: Context) {
    // Redraws go through the same thread as taps, so they stay in order.
    Work.fast.execute { Work.render(ctx) }
  }

  private fun once(ctx: Context) {
    val config = Store.config(ctx) ?: return
    if (!config.loggedIn || config.token.isEmpty() || config.serverUrl.isEmpty()) return

    val waiting = Store.outbox(ctx)
    val finished = HashSet<String>()
    var sent = 0
    var failure: Http.Result? = null
    for (m in waiting) {
      inFlight.add(m.key)
      try {
        val body = JSONObject().put("taskId", m.taskId).put("date", m.date).put("action", m.action)
        if (m.amount != null) body.put("amount", m.amount)
        val r = Http.call("POST", "${config.serverUrl}/api/occurrences/mark", config.token, body.toString())
        when {
          r.ok -> {
            finished.add(m.key)
            sent++
          }
          r.code in 400..499 && r.code != 401 && r.code != 408 && r.code != 429 -> {
            finished.add(m.key) // the server will never take this one
            Store.log(ctx, "Dropped a tick: ${r.error}")
          }
          else -> {
            failure = r
          }
        }
      } finally {
        inFlight.remove(m.key)
      }
      if (failure != null) break
    }
    if (finished.isNotEmpty()) {
      synchronized(Store.outboxLock) { Store.saveOutbox(ctx, Store.outbox(ctx).filter { it.key !in finished }) }
    }

    if (failure?.code == 401) {
      Store.saveStatus(ctx, offline = false, loginExpired = true)
      redraw(ctx)
      return
    }
    if (failure != null) {
      val left = Store.outbox(ctx).size
      Store.saveStatus(ctx, offline = true, loginExpired = false)
      Store.log(ctx, "Server not reachable — $left tick${if (left == 1) "" else "s"} saved, will retry")
      SyncJob.schedule(ctx)
      redraw(ctx)
      return
    }

    val r = Http.call("GET", "${config.serverUrl}/api/board", config.token, null)
    when {
      r.ok && isBoard(r.body) -> {
        Store.saveBoard(ctx, r.body, System.currentTimeMillis())
        Store.saveStatus(ctx, offline = false, loginExpired = false)
      }
      r.code == 401 -> Store.saveStatus(ctx, offline = false, loginExpired = true)
      else -> Store.saveStatus(ctx, offline = true, loginExpired = false)
    }
    if (Store.outbox(ctx).isEmpty()) SyncJob.cancel(ctx) else SyncJob.schedule(ctx)
    redraw(ctx)
    if (sent > 0) OtherWidgets.poke(ctx)
  }

  private fun isBoard(text: String) = try {
    JSONObject(text).has("members")
  } catch (_: Exception) {
    false
  }
}

internal object Http {
  class Result(val code: Int, val body: String, val error: String) {
    val ok get() = code in 200..299
  }

  fun call(method: String, url: String, token: String, body: String?): Result {
    var conn: HttpURLConnection? = null
    return try {
      conn = (URL(url).openConnection() as HttpURLConnection).apply {
        requestMethod = method
        connectTimeout = 7000
        readTimeout = 8000
        useCaches = false
        setRequestProperty("Content-Type", "application/json")
        setRequestProperty("Accept", "application/json")
        setRequestProperty("X-Client", "app")
        setRequestProperty("Authorization", "Bearer $token")
      }
      if (body != null) {
        conn.doOutput = true
        conn.outputStream.use { it.write(body.toByteArray()) }
      }
      val code = conn.responseCode
      val text = (if (code in 200..399) conn.inputStream else conn.errorStream)?.bufferedReader()?.use { it.readText() } ?: ""
      val error = if (code in 200..299) "" else try {
        JSONObject(text).optString("error").ifEmpty { "Request failed ($code)" }
      } catch (_: Exception) {
        "Request failed ($code)"
      }
      Result(code, text, error)
    } catch (_: SocketTimeoutException) {
      Result(0, "", "The server took too long to answer")
    } catch (_: Exception) {
      Result(0, "", "Could not reach the server")
    } finally {
      conn?.disconnect()
    }
  }
}

/** Retries a sync once the phone is online again, when a tick could not be sent. */
class SyncJob : JobService() {
  override fun onStartJob(params: JobParameters): Boolean {
    val ctx = applicationContext
    Thread {
      try {
        Sync.kick(ctx).get(25, TimeUnit.SECONDS)
      } catch (_: Exception) {
        // Retried below if ticks are still waiting.
      }
      jobFinished(params, Store.outbox(ctx).isNotEmpty())
    }.start()
    return true
  }

  override fun onStopJob(params: JobParameters) = true

  companion object {
    private const val ID = 0x4C5A0001

    fun schedule(ctx: Context) {
      try {
        val js = ctx.getSystemService(JobScheduler::class.java) ?: return
        if (js.getPendingJob(ID) != null) return
        js.schedule(
          JobInfo.Builder(ID, ComponentName(ctx, SyncJob::class.java))
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
            .setMinimumLatency(20_000)
            .setBackoffCriteria(30_000, JobInfo.BACKOFF_POLICY_EXPONENTIAL)
            .build(),
        )
      } catch (_: Exception) {
        // The next tap or hourly update tries again.
      }
    }

    fun cancel(ctx: Context) {
      try {
        ctx.getSystemService(JobScheduler::class.java)?.cancel(ID)
      } catch (_: Exception) {
      }
    }
  }
}
