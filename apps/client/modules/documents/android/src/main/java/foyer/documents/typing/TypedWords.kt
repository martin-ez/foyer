package foyer.documents.typing

import android.annotation.SuppressLint
import android.content.ClipboardManager
import android.content.Context
import android.graphics.Color
import android.graphics.PointF
import android.graphics.Rect
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.text.Editable
import android.text.InputFilter
import android.text.InputType
import android.text.Layout
import android.text.Spanned
import android.text.TextWatcher
import android.view.DragEvent
import android.view.Gravity
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.view.inputmethod.BaseInputConnection
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputConnection
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import com.facebook.react.uimanager.PixelUtil
import foyer.documents.words.Letters
import foyer.documents.words.LineOf

/** What `TypedWords` tells whatever it's in. */
internal interface TypedWordsOwner {
  /** Hears that the words or what's chosen in them may have changed. */
  fun changed()

  /** Hears that the field took the caret, once it's where someone put it. */
  fun entered()

  /** Hears that the caret left the field. */
  fun left()

  /** Takes a key, which changes nothing in the field. */
  fun press(key: KeyPress)

  /** Takes several lines, put in place of what's between two places, which stays in the field. */
  fun pasted(lines: String, from: Int, to: Int)
}

/** The words of a field, laid out as React Native draws them under it, with nothing to see but the
 *  caret and what's chosen. */
@SuppressLint("AppCompatCustomView", "ViewConstructor")
internal class TypedWords(context: Context) : EditText(context) {
  /** Where it is: in a row, or waiting for the app to say in which. */
  var owner: TypedWordsOwner? = null

  /** The words, and what's chosen in them. */
  val draft: Draft
    get() = Draft(text.toString(), selectionStart, selectionEnd)

  /** How the caret is drawn. */
  val caretLook = CaretLook()

  private var letters = Letters()
  private var label = ""
  private var colour = Color.TRANSPARENT
  private var takesCaret = false
  private var isTouched = false
  private var hasEntered = false
  private var isInBatch = false
  private var isChanging = false
  private var lastBackspace = 0L

  init {
    background = null
    setPadding(0, 0, 0, 0)
    setTextColor(Color.TRANSPARENT)
    gravity = Gravity.TOP or Gravity.START
    inputType =
      InputType.TYPE_CLASS_TEXT or
        InputType.TYPE_TEXT_FLAG_MULTI_LINE or
        InputType.TYPE_TEXT_FLAG_CAP_SENTENCES or
        InputType.TYPE_TEXT_FLAG_AUTO_CORRECT
    imeOptions = EditorInfo.IME_FLAG_NO_EXTRACT_UI or EditorInfo.IME_FLAG_NO_FULLSCREEN
    breakStrategy = Layout.BREAK_STRATEGY_HIGH_QUALITY
    hyphenationFrequency = Layout.HYPHENATION_FREQUENCY_NONE
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) useBoundsForWidth = false
    isVerticalScrollBarEnabled = false
    overScrollMode = OVER_SCROLL_NEVER
    importantForAutofill = IMPORTANT_FOR_AUTOFILL_NO
    filters = arrayOf(InputFilter { new, from, to, _, _, _ -> onOneLine(new.subSequence(from, to)) })
    addTextChangedListener(
      object : TextWatcher {
        override fun beforeTextChanged(words: CharSequence, at: Int, before: Int, after: Int) {}

        override fun onTextChanged(words: CharSequence, at: Int, before: Int, after: Int) {}

        override fun afterTextChanged(words: Editable) = changed()
      }
    )
  }

  /** Sets the words as they're drawn, with the caret and what's chosen in `colour`. */
  fun look(letters: Letters, colour: Int, label: String) {
    this.label = label
    if (letters == this.letters && colour == this.colour) return
    this.letters = letters
    this.colour = colour
    letters.set(paint, context)
    highlightColor = Color.argb(CHOSEN_ALPHA, Color.red(colour), Color.green(colour), Color.blue(colour))
    val wide = PixelUtil.toPixelFromDIP(CARET_WIDTH).toInt().coerceAtLeast(1)
    val tall = paint.fontMetrics.run { descent - ascent }.coerceAtMost(letters.linePixels.toFloat())
    caretLook.set(colour, wide, tall, letters.linePixels)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      textCursorDrawable = caretLook
      for (handle in listOf(textSelectHandle, textSelectHandleLeft, textSelectHandleRight)) {
        handle?.mutate()?.setTint(colour)
      }
    }
    setLines()
    requestLayout()
  }

  /** Changes the words to those of `next`, touching only what's different, so that the keyboard goes
   *  on with a word it's still putting together. */
  fun say(next: Draft) = changing {
    val (now, words) = text to next.words
    val start = now.commonPrefixWith(words).length
    val same = now.drop(start).commonSuffixWith(words.drop(start)).length
    val end = now.length - same
    val unfinished = BaseInputConnection.getComposingSpanStart(now) until
      BaseInputConnection.getComposingSpanEnd(now)
    if (start < end || start < words.length - same) {
      now.replace(start, end, words, start, words.length - same)
      if (start <= unfinished.last && end > unfinished.first) BaseInputConnection.removeComposingSpans(now)
    }
    choose(next.from, next.to)
  }

  /** Puts the caret at a place, or chooses the words between two. */
  fun choose(from: Int, to: Int) = changing {
    val start = from.coerceIn(0, length())
    setSelection(start, to.coerceIn(start, length()))
  }

  /** Goes on in the words of `there`: what was typed here, where there was only `rest`, goes where its
   *  caret is. */
  fun goOn(there: Draft, rest: String) = changing {
    val typed = draft
    val next = there.with(typed, rest)
    if (next == there) return@changing say(there)
    if (there.after != rest) text.replace(typed.endOfTyped(rest), length(), there.after)
    text.insert(0, there.before)
    choose(next.from, next.to)
  }

  /** Keeps the caret beside the letters that are drawn, which come after those typed: where it was
   *  drawn last, or at `place` in the words. */
  fun keepCaret(place: Int? = null) {
    val laid = layout
    caretLook.keep(
      if (place == null || laid == null) null
      else place.coerceIn(0, length()).let {
        PointF(laid.getPrimaryHorizontal(it), laid.getLineTop(laid.getLineForOffset(it)).toFloat())
      }
    )
    invalidate()
  }

  /** Draws the caret where it is again. */
  fun freeCaret() {
    caretLook.letGo()
    invalidate()
  }

  /** Gives a Backspace before the first letter to its owner, and says whether it did. */
  fun givesBackspace(): Boolean {
    val now = SystemClock.uptimeMillis()
    val isRepeated = now - lastBackspace < BETWEEN_REPEATS
    lastBackspace = now
    if (!draft.isBeforeAll || BaseInputConnection.getComposingSpanStart(text) >= 0) return false
    owner?.press(KeyPress("Backspace", isRepeated))
    return true
  }

  /** Puts words in place of what's chosen, or gives them to its owner when they're several lines. */
  fun paste(words: String) {
    val (from, to) = selectionStart to selectionEnd
    if ('\n' in words.trimEnd('\n')) owner?.pasted(words, from, to)
    else text.replace(from, to, words.trimEnd('\n'))
  }

  /** Takes the caret, with the keyboard. */
  fun takeCaret() = changing {
    if (!isFocused) {
      takesCaret = true
      requestFocus()
    }
    keyboard().showSoftInput(this, 0)
  }

  /** Lets go of the caret, and of the keyboard. */
  fun letGo() {
    keyboard().hideSoftInputFromWindow(windowToken, 0)
    clearFocus()
  }

  override fun requestFocus(direction: Int, before: Rect?): Boolean =
    takesCaret && super.requestFocus(direction, before)

  override fun onFocusChanged(isIn: Boolean, direction: Int, before: Rect?) {
    super.onFocusChanged(isIn, direction, before)
    if (!isIn) {
      takesCaret = false
      owner?.left()
      return
    }
    if (isTouched) hasEntered = true else if (!isChanging) owner?.entered()
  }

  @SuppressLint("ClickableViewAccessibility")
  override fun onTouchEvent(event: MotionEvent): Boolean {
    if (event.actionMasked == MotionEvent.ACTION_DOWN) takesCaret = true
    isTouched = true
    val took = super.onTouchEvent(event)
    isTouched = false
    if (hasEntered) {
      hasEntered = false
      owner?.entered()
    }
    if (event.actionMasked == MotionEvent.ACTION_UP || event.actionMasked == MotionEvent.ACTION_CANCEL) {
      takesCaret = isFocused
    }
    return took
  }

  override fun performAccessibilityAction(action: Int, arguments: Bundle?): Boolean {
    takesCaret = takesCaret || action == AccessibilityNodeInfo.ACTION_CLICK
    return super.performAccessibilityAction(action, arguments)
  }

  override fun onInitializeAccessibilityNodeInfo(info: AccessibilityNodeInfo) {
    super.onInitializeAccessibilityNodeInfo(info)
    info.hintText = label
  }

  override fun onCreateInputConnection(about: EditorInfo): InputConnection? =
    super.onCreateInputConnection(about)?.let { TypingConnection(this, it) }

  override fun onKeyDown(code: Int, event: KeyEvent): Boolean {
    when (code) {
      KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER -> owner?.press(KeyPress("Enter", event))
      KeyEvent.KEYCODE_DEL -> return givesBackspace() || super.onKeyDown(code, event)
      KeyEvent.KEYCODE_TAB -> {}
      else -> return super.onKeyDown(code, event)
    }
    return true
  }

  override fun onKeyUp(code: Int, event: KeyEvent): Boolean =
    code == KeyEvent.KEYCODE_ENTER || code == KeyEvent.KEYCODE_NUMPAD_ENTER || super.onKeyUp(code, event)

  /** Pastes words without how they looked, and takes nothing back, which Foyer does wherever something
   *  was done. */
  override fun onTextContextMenuItem(id: Int): Boolean =
    when (id) {
      android.R.id.undo, android.R.id.redo -> true
      android.R.id.paste, android.R.id.pasteAsPlainText -> {
        val copied = context.getSystemService(ClipboardManager::class.java).primaryClip
        if (copied != null && copied.itemCount > 0) {
          paste(copied.getItemAt(0).coerceToText(context).toString())
        }
        true
      }

      else -> super.onTextContextMenuItem(id)
    }

  override fun onDragEvent(event: DragEvent): Boolean = false

  override fun onBeginBatchEdit() {
    isInBatch = true
  }

  override fun onEndBatchEdit() {
    isInBatch = false
    changed()
  }

  override fun onSelectionChanged(from: Int, to: Int) {
    super.onSelectionChanged(from, to)
    changed()
  }

  /** The page scrolls to the caret, and never the words inside their field. */
  override fun scrollTo(x: Int, y: Int) {}

  private fun changed() {
    if (!isChanging && !isInBatch) owner?.changed()
  }

  private fun changing(change: () -> Unit) {
    val wasChanging = isChanging
    isChanging = true
    beginBatchEdit()
    change()
    endBatchEdit()
    isChanging = wasChanging
  }

  private fun setLines() {
    for (old in text.getSpans(0, length(), LineOf::class.java)) text.removeSpan(old)
    text.setSpan(LineOf(letters.linePixels), 0, length(), Spanned.SPAN_INCLUSIVE_INCLUSIVE)
  }

  private fun onOneLine(words: CharSequence): CharSequence? =
    if (isChanging || '\n' !in words) null else words.toString().replace('\n', ' ')

  private fun keyboard() = context.getSystemService(InputMethodManager::class.java)

  private companion object {
    const val CARET_WIDTH = 2f
    const val CHOSEN_ALPHA = 64
    const val BETWEEN_REPEATS = 150
  }
}
