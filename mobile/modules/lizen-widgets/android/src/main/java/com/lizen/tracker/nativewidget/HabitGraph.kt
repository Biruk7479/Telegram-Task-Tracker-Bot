// The streak graph on the one-task widget when it is made larger: the same
// squares as in the app (src/components/graph.tsx), a column per week with
// Monday on top. Drawn into a picture just big enough for its place.
package com.lizen.tracker.nativewidget

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min

internal object HabitGraph {
  private const val MAX_CELL = 15f

  fun draw(ctx: Context, task: HabitView, look: Look, widthDp: Int, heightDp: Int): Bitmap {
    val scale = min(ctx.resources.displayMetrics.density, 2.75f)
    val step = min(MAX_CELL * 1.25f, (heightDp + 2.5f) / 7.18f)
    val gap = step * 0.2f
    val cell = step - gap
    val weeks = max(2, floor((widthDp + gap) / step).toInt())
    val width = weeks * step - gap
    val height = 7 * step - gap
    val bitmap = Bitmap.createBitmap(max(1, (width * scale).toInt() + 1), max(1, (height * scale).toInt() + 1), Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    canvas.scale(scale, scale)

    val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    val line = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeWidth = max(1.2f, cell * 0.13f)
      color = look.accent
    }
    val today = Habits.dayNumber(task.today)
    val first = today - Habits.weekIndex(today) - 7L * (weeks - 1)
    val start = Habits.dayNumber(task.from)
    val r = max(1.5f, cell * 0.26f)
    val box = RectF()
    for (i in 0..(today - first).toInt()) {
      val x = (i / 7) * step
      val y = (i % 7) * step
      val letter = task.days.getOrNull((first + i - start).toInt())
      if (letter == 'O' || letter == 'E') {
        val inset = line.strokeWidth / 2
        box.set(x + inset, y + inset, x + cell - inset, y + cell - inset)
        canvas.drawRoundRect(box, r, r, line)
        continue
      }
      fill.color = when (letter) {
        'D' -> look.accent
        'P' -> fade(look.accent, 0.45f)
        'M' -> fade(look.text, 0.2f)
        null -> fade(look.text, 0.04f)
        else -> fade(look.text, 0.08f)
      }
      box.set(x, y, x + cell, y + cell)
      canvas.drawRoundRect(box, r, r, fill)
    }
    return bitmap
  }

  private fun fade(color: Int, alpha: Float) = Color.argb((alpha * 255).toInt(), Color.red(color), Color.green(color), Color.blue(color))
}
