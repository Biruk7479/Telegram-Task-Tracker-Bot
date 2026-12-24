// "Which task?": opened by the launcher when a one-task widget is placed (or
// changed later), and by a tap on one that has no task yet. A plain Android
// screen in the widget process, so it opens at once without React Native.
package com.lizen.tracker.nativewidget

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowInsets
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import com.lizen.tracker.widget.Habit as HabitProvider

class HabitPickerActivity : Activity() {
  private var widgetId = AppWidgetManager.INVALID_APPWIDGET_ID
  private lateinit var list: LinearLayout
  private var dark = false
  private var accent = 0

  private val ink get() = if (dark) 0xFFF2F1EE.toInt() else 0xFF1C1B1A.toInt()
  private val quiet get() = if (dark) 0xFFA7ABB8.toInt() else 0xFF5E6372.toInt()

  private fun dp(n: Int) = (n * resources.displayMetrics.density).toInt()

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    setResult(RESULT_CANCELED)
    widgetId = intent?.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId) ?: widgetId
    val provider = try {
      AppWidgetManager.getInstance(this).getAppWidgetInfo(widgetId)?.provider
    } catch (_: Exception) {
      null
    }
    // Only for a one-task widget of ours that is really there.
    if (provider?.packageName != packageName || provider.className != HabitProvider::class.java.name) {
      finish()
      return
    }
    // Placed from a task's page in the app: the task is already known.
    if (Habits.choice(applicationContext, widgetId) == null && Habits.adoptExpected(applicationContext, widgetId) != null) {
      done()
      return
    }

    val config = Store.config(applicationContext)
    dark = when (config?.theme) {
      "dark" -> true
      "light" -> false
      else -> resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES
    }
    accent = Render.look(config, if (dark) 'd' else 'l').accent
    build()
    load(config)
  }

  private fun build() {
    val page = if (dark) 0xFF121211.toInt() else 0xFFF6F6F4.toInt()
    @Suppress("DEPRECATION")
    if (Build.VERSION.SDK_INT < 35) {
      window.statusBarColor = page
      window.navigationBarColor = if (Build.VERSION.SDK_INT >= 26 || dark) page else Color.BLACK
    }
    @Suppress("DEPRECATION")
    window.decorView.systemUiVisibility = if (dark) 0 else
      View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or (if (Build.VERSION.SDK_INT >= 26) View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR else 0)

    list = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(dp(16), dp(18), dp(16), dp(24))
    }
    val scroll = ScrollView(this).apply {
      setBackgroundColor(page)
      isFillViewport = true
      clipToPadding = false
      addView(list, MATCH_PARENT, WRAP_CONTENT)
      setOnApplyWindowInsetsListener { v, insets ->
        if (Build.VERSION.SDK_INT >= 30) {
          val bars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
          v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
        } else {
          @Suppress("DEPRECATION")
          v.setPadding(insets.systemWindowInsetLeft, insets.systemWindowInsetTop, insets.systemWindowInsetRight, insets.systemWindowInsetBottom)
        }
        insets
      }
    }
    setContentView(scroll)
  }

  private fun load(config: Config?) {
    if (config?.loggedIn != true) {
      message("Log in first", "Open Lizen and log in, then add this widget again.")
      return
    }
    val ctx = applicationContext
    if (show()) return
    message("Which task?", "Loading your tasks…")
    Thread {
      val fetched = Habits.fetch(ctx)
      runOnUiThread {
        if (!isFinishing && !show()) {
          message("Which task?", if (fetched) "You have no repeating tasks yet. Add one in Lizen first." else "Could not reach the server. Check your internet and try again.")
        }
      }
    }.start()
  }

  /** Fills the list from what is saved on the phone. False when there is nothing yet. */
  private fun show(): Boolean {
    val ctx = applicationContext
    val snap = Store.snapshot(ctx)
    val meId = snap.config?.meId ?: return false
    val report = Habits.report(ctx)
    val choices = report?.habits?.filter { it.people.containsKey(meId) }?.map { HabitChoice(it.taskId, it.name) }
      ?: return false
    if (choices.isEmpty()) return false
    list.removeAllViews()
    title("Which task?", "It gets its own square: tap it to tick, and watch the streak grow.")
    val now = Habits.choice(ctx, widgetId)
    for (c in choices) {
      val view = Habits.view(snap, report, c)
      row(c, view?.streak ?: 0, now?.taskId == c.taskId)
    }
    return true
  }

  private fun text(value: String, size: Float, color: Int, bold: Boolean = false) = TextView(this).apply {
    text = value
    setTextColor(color)
    setTextSize(TypedValue.COMPLEX_UNIT_SP, size)
    if (bold) typeface = Typeface.DEFAULT_BOLD
  }

  private fun title(title: String, body: String) {
    list.addView(text(title, 26f, ink, bold = true))
    list.addView(text(body, 15f, quiet).apply { setPadding(0, dp(4), 0, dp(14)) })
  }

  private fun message(title: String, body: String) {
    list.removeAllViews()
    title(title, body)
  }

  private fun row(choice: HabitChoice, streak: Int, current: Boolean) {
    val row = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      minimumHeight = dp(58)
      setPadding(dp(16), dp(10), dp(16), dp(10))
      background = GradientDrawable().apply {
        cornerRadius = dp(18).toFloat()
        setColor(if (dark) 0xFF1C1C1B.toInt() else Color.WHITE)
        setStroke(dp(if (current) 2 else 1), if (current) accent else if (dark) 0xFF2C2B29.toInt() else 0xFFE7E5E1.toInt())
      }
      isClickable = true
      isFocusable = true
      setOnClickListener { choose(choice) }
    }
    row.addView(text(choice.name, 17f, ink).apply { maxLines = 2 }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
    row.addView(ImageView(this).apply {
      setImageResource(R.drawable.lz_ic_fire)
      setColorFilter(if (streak > 0) 0xFFF0812B.toInt() else quiet)
    }, LinearLayout.LayoutParams(dp(18), dp(18)).apply { marginStart = dp(12) })
    row.addView(text(streak.toString(), 16f, if (streak > 0) ink else quiet, bold = true).apply { setPadding(dp(4), 0, 0, 0) })
    list.addView(row, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { bottomMargin = dp(8) })
  }

  private fun choose(choice: HabitChoice) {
    Habits.choose(applicationContext, widgetId, choice)
    done()
  }

  /** The launcher only keeps the widget after RESULT_OK; the drawing happens in the background. */
  private fun done() {
    setResult(RESULT_OK, Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId))
    val ctx = applicationContext
    Work.fast.execute { Work.render(ctx) }
    ctx.sendBroadcast(Intents.action(ctx, Intents.SYNC))
    finish()
  }
}
