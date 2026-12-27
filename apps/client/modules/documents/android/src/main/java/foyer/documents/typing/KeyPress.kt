package foyer.documents.typing

import android.view.KeyEvent

/** A key someone pressed, by the name a browser gives it, with those they held. */
internal data class KeyPress(
  val name: String,
  val isRepeated: Boolean = false,
  val alt: Boolean = false,
  val control: Boolean = false,
  val meta: Boolean = false,
  val shift: Boolean = false,
) {
  constructor(name: String, event: KeyEvent) : this(
    name,
    isRepeated = event.repeatCount > 0,
    alt = event.isAltPressed,
    control = event.isCtrlPressed,
    meta = event.isMetaPressed,
    shift = event.isShiftPressed,
  )

  val body: Map<String, Any>
    get() = mapOf(
      "key" to name,
      "repeat" to isRepeated,
      "altKey" to alt,
      "ctrlKey" to control,
      "metaKey" to meta,
      "shiftKey" to shift,
    )
}
