package foyer.documents.words

import android.content.Context
import android.graphics.RectF
import android.text.Layout
import android.text.SpannableString
import android.text.Spanned
import android.text.StaticLayout
import com.facebook.react.uimanager.PixelUtil
import kotlin.math.ceil

/** Words laid out as React Native draws them, to find a place among them or how wide their lines are.
 *  It needs no view, so it works on any thread. All it's given and gives is in points. */
internal class LaidWords(
  private val words: String,
  letters: Letters,
  width: Double,
  context: Context,
) {
  private val line = letters.line
  private val layout: Layout

  init {
    val set = SpannableString(words)
    set.setSpan(LineOf(letters.linePixels), 0, words.length, Spanned.SPAN_INCLUSIVE_INCLUSIVE)
    val across = ceil(PixelUtil.toPixelFromDIP(width)).toInt()
    layout =
      StaticLayout.Builder.obtain(set, 0, words.length, letters.paint(context), across)
        .setBreakStrategy(Layout.BREAK_STRATEGY_HIGH_QUALITY)
        .setHyphenationFrequency(Layout.HYPHENATION_FREQUENCY_NONE)
        .setUseLineSpacingFromFallbacks(true)
        .build()
  }

  /** How many characters come before a point, counted as JavaScript does. */
  fun place(x: Double, y: Double): Int {
    if (words.isEmpty()) return 0
    val on = layout.getLineForVertical(PixelUtil.toPixelFromDIP(y).toInt())
    return layout.getOffsetForHorizontal(on, PixelUtil.toPixelFromDIP(x))
  }

  fun lineWidths(): List<Double> =
    (0 until layout.lineCount).map { PixelUtil.toDIPFromPixel(layout.getLineMax(it)).toDouble() }

  /** Where the caret is before the character at `place`, as tall as its line. */
  fun caret(place: Int): RectF {
    if (words.isEmpty()) return RectF(0f, 0f, 0f, line.toFloat())
    val before = place.coerceIn(0, words.length)
    val on = layout.getLineForOffset(before)
    val x = PixelUtil.toDIPFromPixel(layout.getPrimaryHorizontal(before))
    val top = PixelUtil.toDIPFromPixel(layout.getLineTop(on).toFloat())
    val bottom = PixelUtil.toDIPFromPixel(layout.getLineBottom(on).toFloat())
    return RectF(x, top, x, bottom)
  }

  companion object {
    /** How wide words are on one line. */
    fun width(words: String, letters: Letters, context: Context): Double =
      PixelUtil.toDIPFromPixel(letters.paint(context).measureText(words)).toDouble()
  }
}
