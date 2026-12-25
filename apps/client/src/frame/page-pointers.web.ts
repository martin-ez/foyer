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

/** Tells whether a finger or the mouse is down anywhere on the page each time that changes, before
 *  what they press hears of it, until what it gives is called. */
export function followDown(tell: (isDown: boolean) => void): () => void {
  const down = () => tell(true);
  const lifted = () => tell(false);
  window.addEventListener("pointerdown", down, beforeThePage);
  window.addEventListener("pointerup", lifted, beforeThePage);
  window.addEventListener("pointercancel", lifted, beforeThePage);
  return () => {
    window.removeEventListener("pointerdown", down, beforeThePage);
    window.removeEventListener("pointerup", lifted, beforeThePage);
    window.removeEventListener("pointercancel", lifted, beforeThePage);
  };
}

const beforeThePage = { capture: true };

/** What's at the point of the window where the finger or the mouse is. */
export function elementUnder({ x, y }: { x: number; y: number }): Element | null {
  return document.elementFromPoint(x, y);
}
