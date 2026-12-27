package foyer.documents.typing

import android.content.Context
import android.graphics.Canvas
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup

/** Where a field waits, unseen and out of a finger's way. It has a size, as Android gives keys only to
 *  what has one. */
internal class WaitingPlace(context: Context) : ViewGroup(context) {
  init {
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
    setWillNotDraw(true)
  }

  /** Takes a field that's in nothing now, with its focus. */
  fun take(field: TypedWords) = attachViewToParent(field, -1, field.layoutParams)

  /** Lets go of a field, which keeps its focus. */
  fun give(field: TypedWords) {
    clearChildFocus(field)
    detachViewFromParent(field)
  }

  override fun onMeasure(wide: Int, tall: Int) = setMeasuredDimension(1, 1)

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {}

  override fun dispatchTouchEvent(event: MotionEvent): Boolean = false

  override fun dispatchDraw(canvas: Canvas) {}

  companion object {
    /** The place in the window that `row` is in. */
    fun over(row: View): WaitingPlace {
      val window = row.rootView.findViewById<ViewGroup>(android.R.id.content)
      for (at in 0 until window.childCount) (window.getChildAt(at) as? WaitingPlace)?.let { return it }
      return WaitingPlace(row.context).also(window::addView)
    }
  }
}
