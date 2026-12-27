package foyer.documents.typing

import android.icu.text.BreakIterator

/** Words as they are, with the caret between two of their letters, or some of them chosen. */
internal data class Draft(val words: String = "", val from: Int = 0, val to: Int = 0) {
  val isBeforeAll: Boolean
    get() = from == 0 && to == 0

  val before: String
    get() = words.substring(0, from)

  val after: String
    get() = words.substring(to)

  /** Where what was typed here ends, when there was only `rest` before that. */
  fun endOfTyped(rest: String): Int = words.length - words.commonSuffixWith(rest).length

  /** These with what was typed in `typed`, where there was only `rest`, in place of what's chosen. */
  fun with(typed: Draft, rest: String): Draft {
    val end = typed.endOfTyped(rest)
    if (end == 0) return this
    val words = before + typed.words.take(end) + after
    return Draft(words, from + minOf(typed.from, end), from + minOf(typed.to, end))
  }

  /** These without what's chosen, or without the letter before the caret. */
  fun withoutLetter(): Draft {
    val letters = BreakIterator.getCharacterInstance()
    letters.setText(words)
    val start = if (from == to && from > 0) letters.preceding(from) else from
    return Draft(words.removeRange(start, to), start, start)
  }
}
