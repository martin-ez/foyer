package foyer.documents.typing

import android.os.Handler
import android.os.Looper
import java.lang.ref.WeakReference

/** What someone types right after a key that only the app can answer, such as Return, which can take
 *  the caret to another row. The field waits away from the rows until the app has, still with the
 *  keyboard, and then goes on where the caret is, with what was typed in it. */
internal object HeldTyping : TypedWordsOwner {
  val isWaiting: Boolean
    get() = waiting != null

  private class Step(val typed: Draft, val rest: String, val key: KeyPress?)

  private const val LONGEST_WAIT = 2_000L

  private val main = Handler(Looper.getMainLooper())
  private val givesUp = Runnable { settle() }
  private val steps = ArrayDeque<Step>()
  private var waiting: TypedWords? = null
  private var rest = ""
  private var asked = WeakReference<WritingField>(null)
  private var behind = WeakReference<WritingField>(null)
  private var count = 0
  private var waits = 0

  /** Takes a field out of its row, with only `rest` left in it, until the app has seen `count` things
   *  of the row. */
  fun hold(field: TypedWords, rest: String, row: WritingField, count: Int) {
    waiting = field
    WaitingPlace.over(row).take(field)
    field.owner = this
    behind = WeakReference(row)
    row.drawCaretLeft(field.caretLook)
    startWith(rest)
    wait(row, count)
  }

  /** Notes that the app has seen `count` things of `row`. */
  fun answered(row: WritingField, count: Int) {
    if (isWaiting && row === asked.get() && count >= this.count) settleSoon()
  }

  /** Goes on once React Native has shown all of the app's answer, the row that takes the caret
   *  included. */
  fun settleSoon() {
    val wait = waits
    main.post { if (isWaiting && wait == waits) settle() }
  }

  /** Lets go of the caret, and of what was typed. */
  fun letGo() {
    waiting?.letGo()
    left()
  }

  override fun press(key: KeyPress) {
    val typed = waiting?.draft ?: return
    steps.add(Step(typed, rest, key))
    startWith(if (key.name == "Backspace") typed.words else typed.after)
  }

  override fun pasted(lines: String, from: Int, to: Int) {
    val now = waiting?.draft ?: return
    val caret = from + lines.length
    steps.add(Step(Draft(now.words.replaceRange(from, to, lines), caret, caret), rest, null))
    startWith(now.words.substring(to))
  }

  override fun changed() {}

  override fun entered() {}

  override fun left() {
    val field = waiting ?: return
    stop()
    main.post { (field.parent as? WaitingPlace)?.removeView(field) }
    WritingField.typing?.left()
  }

  private fun wait(row: WritingField, count: Int) {
    asked = WeakReference(row)
    this.count = count
    waits += 1
    main.removeCallbacks(givesUp)
    main.postDelayed(givesUp, LONGEST_WAIT)
  }

  private fun settle() {
    val field = waiting ?: return
    val row = WritingField.typing?.takeIf { it.rootView === field.rootView } ?: return letGo()
    var here = row.said()
    while (steps.isNotEmpty()) {
      val step = steps.removeFirst()
      here = here.with(step.typed, step.rest)
      if (step.key?.name == "Backspace" && !here.isBeforeAll) here = here.withoutLetter()
      else return wait(row, row.tell(here, step.key))
    }
    stop()
    (field.parent as WaitingPlace).give(field)
    row.goOn(field, here, rest)
  }

  private fun stop() {
    main.removeCallbacks(givesUp)
    steps.clear()
    behind.get()?.drawCaretLeft(null)
    waiting = null
  }

  private fun startWith(rest: String) {
    this.rest = rest
    waiting?.say(Draft(rest))
  }
}
