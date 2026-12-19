import type { Shown } from "../design/edge-scroll";
import { sizes } from "../design/tokens";
import type { DragScroll } from "../shell/drag-scroll";
import { keyboardNow } from "../shell/keyboard-height";
import { paletteHeightNow } from "../shell/palette-height";
import { touchKeyboardOf } from "../shell/touch-keyboard";
import { shownOfWindow } from "../shell/window-shown";

/** Hears in `then` the part of the window lines typed in `scroller` show in, in its points: the
 *  part of the scroller, if any, that shows above a keyboard, the strip over a touch keyboard and
 *  iPadOS's palette. */
export function roomForLines(scroller: DragScroll | null, then: (room: Shown) => void): void {
  const shown = shownOfWindow();
  const { window, keyboard } = keyboardNow();
  const stripped = touchKeyboardOf(keyboard) > 0 ? sizes.typing.strip.height : 0;
  const room = {
    top: shown.top,
    bottom: Math.min(shown.bottom - stripped, window - paletteHeightNow()),
  };
  if (!scroller) {
    then(room);
    return;
  }
  scroller.shows((box) =>
    then({ top: Math.max(room.top, box.top), bottom: Math.min(room.bottom, box.bottom) }),
  );
}
