import type { Point } from "./sheet-camera";

/** What brings a page's paper button, and its switcher of papers, into sight. */
export type PaperCorner = {
  /** A pointer or the Pencil is near the corner, or near the switcher while it's out. */
  near: boolean;
  /** A touch showed the button for a while: the page opening or turning, or a tap near it. */
  touched: boolean;
  /** Something in the corner has the keyboard's focus. */
  focused: boolean;
  /** The switcher of papers is out, in place of the button. */
  open: boolean;
};

/** What happens around a page's corner. */
export type CornerEvent =
  /** A pointer or the Pencil moved, `near` the corner or not, and over the button or not. */
  | { type: "pointed"; near: boolean; over: boolean }
  /** The page opened or turned, on a touch screen. */
  | { type: "opened" }
  /** The page itself was tapped, `near` its corner or not. */
  | { type: "tapped"; near: boolean }
  /** The while a touch shows the button for has gone by. */
  | { type: "timedOut" }
  /** The button was pressed. */
  | { type: "pressed" }
  /** Something in the corner took the keyboard's focus or lost it. */
  | { type: "focused"; focused: boolean };

/** A page's corner as it opens, with nothing in sight. */
export const atRest: PaperCorner = { near: false, touched: false, focused: false, open: false };

/** Whether anything in the page's corner shows: the button, or the switcher in its place. */
export function cornerShows({ near, touched, focused, open }: PaperCorner): boolean {
  return near || touched || focused || open;
}

/** The page's corner once `event` has happened. Coming near shows the button, and hovering it or
 *  pressing it slides the switcher out, which stays while the pointer or the keyboard's focus is
 *  near it, until the page is tapped. A touch shows the button until `timedOut`. */
export function cornerAfter(corner: PaperCorner, event: CornerEvent): PaperCorner {
  switch (event.type) {
    case "pointed": {
      const open = event.near && (corner.open || event.over);
      return { ...corner, near: event.near, open: open || (corner.open && corner.focused) };
    }
    case "opened":
      return { ...corner, touched: true };
    case "tapped":
      if (corner.open) return { ...corner, open: false, touched: false };
      return { ...corner, touched: event.near };
    case "timedOut":
      return { ...corner, touched: false };
    case "pressed":
      return { ...corner, open: true, touched: false };
    case "focused": {
      const left = corner.focused && !event.focused;
      return { ...corner, focused: event.focused, open: corner.open && (!left || corner.near) };
    }
  }
}

/** Where a page is tapped, in its points, for its paper button to hear. */
export class PageTaps {
  #listener: ((at: Point) => void) | null = null;

  /** Tells whoever hears the page's taps that it was tapped at `at`. */
  tapped(at: Point) {
    this.#listener?.(at);
  }

  /** Hears the page's taps until the returned function is called. */
  hear(listener: (at: Point) => void): () => void {
    this.#listener = listener;
    return () => {
      if (this.#listener === listener) this.#listener = null;
    };
  }
}
