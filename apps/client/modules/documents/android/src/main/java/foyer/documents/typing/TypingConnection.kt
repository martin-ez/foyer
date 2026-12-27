package foyer.documents.typing

import android.os.Build
import android.view.inputmethod.InputConnection
import android.view.inputmethod.InputConnectionWrapper
import android.view.inputmethod.TextAttribute
import androidx.annotation.RequiresApi

/** What the keyboard does to the words of `field`, but for what only the app can answer: Return,
 *  Backspace before the first letter, and several lines at once. */
internal class TypingConnection(private val field: TypedWords, onWords: InputConnection) :
  InputConnectionWrapper(onWords, true) {
  override fun commitText(text: CharSequence, at: Int): Boolean =
    givesLines(text) || super.commitText(text, at)

  @RequiresApi(Build.VERSION_CODES.TIRAMISU)
  override fun commitText(text: CharSequence, at: Int, more: TextAttribute?): Boolean =
    givesLines(text) || super.commitText(text, at, more)

  override fun deleteSurroundingText(before: Int, after: Int): Boolean =
    (before > 0 && field.givesBackspace()) || super.deleteSurroundingText(before, after)

  override fun deleteSurroundingTextInCodePoints(before: Int, after: Int): Boolean =
    (before > 0 && field.givesBackspace()) ||
      super.deleteSurroundingTextInCodePoints(before, after)

  override fun performEditorAction(action: Int): Boolean = givesLines("\n")

  private fun givesLines(text: CharSequence): Boolean {
    if ('\n' !in text) return false
    super.finishComposingText()
    if (text.toString() == "\n") field.owner?.press(KeyPress("Enter")) else field.paste(text.toString())
    return true
  }
}
