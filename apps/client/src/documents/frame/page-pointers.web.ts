import type { PointerFollower } from "./finger";

/** Hears of the fingers and the mouse anywhere on the page, until what it gives is called. */
export function followPointers({ moved, ended }: PointerFollower): () => void {
  window.addEventListener("pointermove", moved);
  window.addEventListener("pointerup", ended);
  window.addEventListener("pointercancel", ended);
  return () => {
    window.removeEventListener("pointermove", moved);
    window.removeEventListener("pointerup", ended);
    window.removeEventListener("pointercancel", ended);
  };
}

/** What's at the point of the window where the finger or the mouse is. */
export function elementUnder({ x, y }: { x: number; y: number }): Element | null {
  return document.elementFromPoint(x, y);
}
