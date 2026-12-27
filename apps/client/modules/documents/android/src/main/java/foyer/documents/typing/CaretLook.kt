package foyer.documents.typing

import android.graphics.Canvas
import android.graphics.ColorFilter
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.drawable.Drawable

/** Draws the caret as tall as the letters, in the middle of its line. Android keeps the first drawing
 *  it's given for a field, so this one changes with the words. */
internal class CaretLook : Drawable() {
  private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
  private var wide = 0
  private var tall = 0f
  private var line = 0

  /** Sets how it looks, in pixels, in a line `line` tall. */
  fun set(colour: Int, wide: Int, tall: Float, line: Int) {
    paint.color = colour
    this.wide = wide
    this.tall = tall
    this.line = line
    invalidateSelf()
  }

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
