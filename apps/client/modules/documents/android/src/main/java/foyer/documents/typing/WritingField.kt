package foyer.documents.typing

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.os.Bundle
import android.view.MotionEvent
import android.view.accessibility.AccessibilityManager
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.EditText
import com.facebook.react.uimanager.PointerEvents
import com.facebook.react.uimanager.ReactPointerEventsView
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import foyer.documents.words.Letters
import java.lang.ref.WeakReference

/** The field over the words of a row or a title, which are drawn under it. It takes what someone
 *  types and tells the app, which says what the words are from then on. Most of a page's fields never
 *  take the caret, so what types is made only once one does. */
@SuppressLint("ViewConstructor")
internal class WritingField(context: Context, appContext: AppContext) :
  ExpoView(context, appContext), ReactPointerEventsView, TypedWordsOwner {
  private val onTyped by EventDispatcher()
  private val onChosen by EventDispatcher()
  private val onEntered by EventDispatcher()
  private val onTook by EventDispatcher()
  private val onLeft by EventDispatcher()
  private val onKey by EventDispatcher()

  /** The words as the app has them, once it had seen `seen` things typed here, with the caret where
   *  `caret` says. */
  var words = ""
  var seen = 0
  var caret = intArrayOf()

  /** The caret the app asks this field to take: which time it asks, from where and to where. */
  var asked = intArrayOf()
  var letters = Letters()
  var colour = Color.TRANSPARENT
  var label = ""
  var isTitle = false

  private var field: TypedWords? = null
  private var caretLeft: CaretLook? = null
  private var told = Draft()
  private var wanted: Draft? = null
  private var count = 0
  private var taken = 0

  private val takesTouches: Boolean
    get() = isTitle || rowsTakeTouches || typing === this

  override val pointerEvents: PointerEvents
    get() = if (takesTouches) PointerEvents.AUTO else PointerEvents.NONE

  init {
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_YES
  }

  /** Takes in what the app said last, unless someone typed here since, which it's still to answer. */
  fun settle() {
    if (isReadAloud()) made()
    field?.let {
      it.look(letters, colour, label)
      if (seen >= count && told.words != words) it.say(said())
      if (seen >= count) it.freeCaret() else if (caret.size == 2) it.keepCaret(caret[1])
    }
    takeCaret()
    HeldTyping.answered(this, seen)
  }

  /** Lets go of the caret. */
  fun leave() {
    if (HeldTyping.isWaiting && typing === this) HeldTyping.letGo() else field?.letGo()
  }

  /** The words as the app has them, with the caret where it wants it, or at their end. */
  fun said(): Draft {
    val (from, to) = if (caret.size == 2) caret.toList() else listOf(words.length, words.length)
    val start = from.coerceIn(0, words.length)
    val now = wanted ?: Draft(words, start, to.coerceIn(start, words.length))
    wanted = null
    told = now
    return now
  }

  /** Tells the app of words typed here and of a key pressed after them, if any, and says how many
   *  things it has to have seen by the time it answers. */
  fun tell(typed: Draft, key: KeyPress?): Int {
    if (typed.words != told.words) tell(typed)
    if (key == null) return count
    count += 1
    val now = mapOf("words" to typed.words, "from" to typed.from, "to" to typed.to, "count" to count)
    onKey(key.body + now)
    return count
  }

  /** Takes a field that has the caret, to go on in the words of `there` with what was typed in it
   *  where there was only `rest`. */
  fun goOn(field: TypedWords, there: Draft, rest: String) {
    this.field?.let(::removeView)
    this.field = field
    field.look(letters, colour, label)
    attachViewToParent(field, -1, field.layoutParams)
    lay(field, width, height)
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
    field.goOn(there, rest)
    field.owner = this
    field.freeCaret()
    field.takeCaret()
    changed()
    if (field.draft != there) field.keepCaret(there.to)
  }

  override fun press(key: KeyPress) {
    val field = field ?: return
    val typed = field.draft
    val count = tell(typed, key)
    HeldTyping.hold(given(field), if (key.name == "Backspace") typed.words else typed.after, this, count)
  }

  override fun pasted(lines: String, from: Int, to: Int) {
    val field = field ?: return
    val now = field.draft.words
    val caret = from + lines.length
    val count = tell(Draft(now.replaceRange(from, to, lines), caret, caret), null)
    HeldTyping.hold(given(field), now.substring(to), this, count)
  }

  override fun changed() {
    val field = field ?: return
    val now = field.draft
    if (now.words != told.words) return tell(now)
    if (now == told || !field.isFocused || typing !== this) return
    told = now
    onChosen(mapOf("words" to now.words, "from" to now.from, "to" to now.to))
  }

  override fun entered() {
    typing = this
    told = field?.draft ?: return
    onEntered(mapOf("from" to told.from, "to" to told.to))
  }

  override fun left() {
    if (typing === this) typing = null
    post { if (typing == null) onLeft(emptyMap()) }
  }

  override fun dispatchTouchEvent(event: MotionEvent): Boolean {
    if (event.actionMasked == MotionEvent.ACTION_DOWN) {
      if (!takesTouches) return false
      made()
    }
    return super.dispatchTouchEvent(event)
  }

  override fun onInitializeAccessibilityNodeInfo(info: AccessibilityNodeInfo) {
    super.onInitializeAccessibilityNodeInfo(info)
    info.className = EditText::class.java.name
    info.text = words
    info.hintText = label
    info.isEditable = true
    info.isClickable = true
    info.addAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_CLICK)
  }

  override fun performAccessibilityAction(action: Int, arguments: Bundle?): Boolean =
    if (action == AccessibilityNodeInfo.ACTION_CLICK) made().performAccessibilityAction(action, arguments)
    else super.performAccessibilityAction(action, arguments)

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    takeCaret()
  }

  /** Goes on drawing the caret where it was when its field left, or no longer. */
  fun drawCaretLeft(look: CaretLook?) {
    caretLeft = look
    invalidate()
  }

  override fun dispatchDraw(canvas: Canvas) {
    super.dispatchDraw(canvas)
    caretLeft?.drawLast(canvas)
  }

  override fun onDetachedFromWindow() {
    super.onDetachedFromWindow()
    if (typing === this) typing = null
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    field?.let { lay(it, right - left, bottom - top) }
    takeCaret()
  }

  override val shouldUseAndroidLayout = true

  private fun takeCaret() {
    if (asked.size != 3 || asked[0] == taken || seen < count) return
    if (!isAttachedToWindow || width == 0 || height == 0) return
    taken = asked[0]
    val start = asked[1].coerceIn(0, words.length)
    wanted = Draft(words, start, asked[2].coerceIn(start, words.length))
    val last = typing
    typing = this
    onTook(mapOf("asked" to taken))
    if (HeldTyping.isWaiting) return HeldTyping.settleSoon()
    val theirs = last?.field?.takeIf { last !== this && it.isFocused && last.rootView === rootView }
    if (theirs != null) return goOn(last.given(theirs), said(), theirs.text.toString())
    val field = made()
    field.takeCaret()
    field.say(said())
  }

  private fun tell(now: Draft) {
    count += 1
    field?.keepCaret()
    onTyped(mapOf("words" to now.words, "before" to told.words, "caret" to now.to, "count" to count))
    told = now
  }

  private fun given(field: TypedWords): TypedWords {
    this.field = null
    clearChildFocus(field)
    detachViewFromParent(field)
    invalidate()
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_YES
    return field
  }

  private fun made(): TypedWords {
    field?.let { return it }
    val field = TypedWords(context)
    this.field = field
    field.look(letters, colour, label)
    field.say(said())
    field.owner = this
    addView(field)
    lay(field, width, height)
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
    return field
  }

  private fun lay(field: TypedWords, wide: Int, tall: Int) {
    val canHaveCaret = wide > 0 && tall > 0
    if (!canHaveCaret) return
    field.measure(
      MeasureSpec.makeMeasureSpec(wide, MeasureSpec.EXACTLY),
      MeasureSpec.makeMeasureSpec(tall, MeasureSpec.EXACTLY),
    )
    field.layout(0, 0, wide, tall)
  }

  private fun isReadAloud(): Boolean =
    context.getSystemService(AccessibilityManager::class.java).isTouchExplorationEnabled

  companion object {
    /** Whether the fields of rows take touches, as those of titles always do. */
    var rowsTakeTouches = false

    private var on = WeakReference<WritingField>(null)

    /** The field with the caret. */
    var typing: WritingField?
      get() = on.get()
      private set(field) {
        on = WeakReference(field)
      }
  }
}
