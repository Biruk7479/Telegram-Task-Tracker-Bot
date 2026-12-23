// Fills the scrolling task list of "My today". Android asks for the rows here
// (in the ":widget" process) after every redraw; they are built from the same
// files as the rest of the widget.
package com.lizen.tracker.nativewidget

import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import android.widget.RemoteViewsService

class TodayListService : RemoteViewsService() {
  override fun onGetViewFactory(intent: Intent): RemoteViewsFactory = TodayRows(
    applicationContext,
    intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, 0),
    intent.getStringExtra(VARIANT)?.firstOrNull() ?: 'l',
  )

  companion object {
    const val VARIANT = "variant"
  }
}

private class TodayRows(private val ctx: Context, private val widgetId: Int, private val variant: Char) : RemoteViewsService.RemoteViewsFactory {
  @Volatile private var rows: List<RemoteViews> = emptyList()
  @Volatile private var ids: List<Long> = emptyList()

  override fun onCreate() {}

  override fun onDataSetChanged() {
    try {
      val snap = Store.snapshot(ctx)
      val config = snap.config
      val board = snap.board
      if (config == null || board == null || !config.loggedIn) {
        rows = emptyList()
        ids = emptyList()
        return
      }
      val look = Render.look(config, variant)
      val (w, _) = Render.sizeDp(ctx, AppWidgetManager.getInstance(ctx), widgetId, 320, 250)
      val s = Render.scale(config, w, 300f)
      val shadow = Render.shadow(config)
      val list = Lists.mine(board, config.meId, config.showCompleted)
      rows = list.mapIndexed { i, o ->
        Render.Rows.view(ctx, o, look, s, board, true, look.accent, i < list.size - 1, shadow).apply {
          if (o.status != "void") {
            setOnClickFillInIntent(R.id.lz_r_root, Intent().putExtra(Intents.TASK_ID, o.taskId).putExtra(Intents.DATE, o.date))
          }
        }
      }
      ids = list.map { it.key.hashCode().toLong() }
    } catch (e: Exception) {
      Store.log(ctx, "Could not load the task list: ${e.message}")
    }
  }

  override fun onDestroy() {}

  override fun getCount() = rows.size

  override fun getViewAt(position: Int): RemoteViews = rows.getOrNull(position) ?: RemoteViews(ctx.packageName, R.layout.lz_row)

  override fun getLoadingView(): RemoteViews? = null

  // Plain rows and rows with a text shadow (very see-through backgrounds).
  override fun getViewTypeCount() = 2

  override fun getItemId(position: Int) = ids.getOrNull(position) ?: position.toLong()

  override fun hasStableIds() = true
}
