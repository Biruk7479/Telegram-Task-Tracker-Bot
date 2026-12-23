package com.lizen.tracker.nativewidget

import android.app.Application
import android.content.Context
import android.os.Build
import java.io.File

/**
 * The native widgets run in the app's ":widget" process. MainApplication asks
 * this first and skips starting React Native there, which keeps that process
 * small and quick to start (plugins/withWidgetProcess.js adds the check).
 */
object WidgetProcess {
  @Volatile private var cached: Boolean? = null

  @JvmStatic
  fun isWidgetProcess(@Suppress("UNUSED_PARAMETER") context: Context): Boolean {
    cached?.let { return it }
    val name = if (Build.VERSION.SDK_INT >= 28) {
      Application.getProcessName()
    } else {
      try {
        File("/proc/self/cmdline").readText().trim { it <= ' ' || it == '\u0000' }
      } catch (_: Exception) {
        ""
      }
    }
    return name.endsWith(":widget").also { cached = it }
  }
}
