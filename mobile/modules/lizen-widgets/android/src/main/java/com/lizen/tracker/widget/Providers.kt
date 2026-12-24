// The native widgets. The first two class names are the ones the old JavaScript
// widgets had, so widgets already on a home screen switch over by themselves.
package com.lizen.tracker.widget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.os.Bundle
import com.lizen.tracker.nativewidget.Work

/** "My today": your checklist. */
class Today : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = Work.onSystemUpdate(context, goAsync())

  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) =
    Work.onResize(context, goAsync())
}

/** "Everything": scores, both checklists, the week and savings. */
class Board : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = Work.onSystemUpdate(context, goAsync())

  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) =
    Work.onResize(context, goAsync())
}

/** "One task": a single square that ticks one task and shows its streak. */
class Habit : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = Work.onSystemUpdate(context, goAsync())

  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) =
    Work.onResize(context, goAsync())

  override fun onDeleted(context: Context, ids: IntArray) = Work.onHabitsDeleted(context, ids)
}
