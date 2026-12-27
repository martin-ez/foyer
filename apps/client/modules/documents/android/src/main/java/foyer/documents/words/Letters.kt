package foyer.documents.words

import android.content.Context
import android.graphics.Paint
import android.text.TextPaint
import android.text.style.LineHeightSpan
import com.facebook.react.uimanager.PixelUtil
import com.facebook.react.views.text.ReactTypefaceUtils
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import kotlin.math.ceil
import kotlin.math.floor

/** How words are set: in which font, how far apart their lines are, and how much closer their letters
 *  are than usual. */
internal data class Letters(
  @Field val family: String = "",
  @Field val size: Double = 16.0,
  @Field val weight: Int = 400,
  @Field val line: Double = 22.0,
  @Field val spacing: Double = 0.0,
) : Record {
  /** How tall a line is, in the screen's pixels, rounded as React Native does. */
  val linePixels: Int
    get() = ceil(PixelUtil.toPixelFromDIP(line)).toInt()

  /** Has `paint` set words exactly as React Native does, so that each letter lies where it draws it,
   *  with numbers as tall as capitals. */
  fun set(paint: TextPaint, context: Context) {
    val pixels = ceil(PixelUtil.toPixelFromDIP(size))
    val plain = ReactTypefaceUtils.applyStyles(null, 0, weight, family, context.assets)
    val adjusted = ReactTypefaceUtils.getFontWeightAdjustment(context)
    paint.typeface = ReactTypefaceUtils.applyFontWeightAdjustment(plain, adjusted)
    paint.textSize = pixels
    paint.letterSpacing = PixelUtil.toPixelFromDIP(spacing) / pixels
    paint.fontFeatureSettings = "'lnum'"
    paint.isSubpixelText = true
    paint.isLinearText = true
  }

  fun paint(context: Context): TextPaint =
    TextPaint(Paint.ANTI_ALIAS_FLAG).also { set(it, context) }
}

/** Makes each line `height` pixels tall, with its letters in the middle, as React Native's own does. */
internal class LineOf(val height: Int) : LineHeightSpan {
  override fun chooseHeight(
    text: CharSequence,
    start: Int,
    end: Int,
    spanStart: Int,
    lineTop: Int,
    metrics: Paint.FontMetricsInt,
  ) {
    val more = (height - (metrics.descent - metrics.ascent)) / 2f
    metrics.ascent -= ceil(more).toInt()
    metrics.descent += floor(more).toInt()
    if (start == 0) metrics.top = metrics.ascent
    if (end == text.length) metrics.bottom = metrics.descent
  }
}
