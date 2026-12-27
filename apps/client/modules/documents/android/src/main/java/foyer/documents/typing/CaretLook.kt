package foyer.documents.typing

import android.graphics.Canvas
import android.graphics.ColorFilter
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.drawable.Drawable

/** Draws the caret as tall as the letters, in the middle of a line `line` pixels tall. A field
 *  without words has a lower line of its own, whose top is where the line starts all the same. */
internal class CaretLook(
  colour: Int,
  private val wide: Int,
  private val tall: Float,
  private val line: Int,
) : Drawable() {
  private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = colour }

  override fun draw(canvas: Canvas) {
    val top = bounds.top + (line - tall) / 2
    val left = bounds.left.toFloat()
    canvas.drawRoundRect(left, top, left + wide, top + tall, wide / 2f, wide / 2f, paint)
  }

  override fun getIntrinsicWidth(): Int = wide

  override fun setAlpha(alpha: Int) {
    paint.alpha = alpha
  }

  override fun setColorFilter(filter: ColorFilter?) {
    paint.colorFilter = filter
  }

  @Deprecated("Deprecated in Java")
  override fun getOpacity(): Int = PixelFormat.TRANSLUCENT
}
