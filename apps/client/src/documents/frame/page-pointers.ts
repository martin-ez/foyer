import { addPointerFollower, underPointer } from "../ipad/pointers";
import type { PointerFollower } from "./finger";

/** Hears of the fingers and the mouse anywhere on the page, until what it gives is called. */
export function followPointers(follower: PointerFollower): () => void {
  return addPointerFollower(follower);
}

/** What's at the point of the window where the finger or the mouse is. */
export function elementUnder(_: { x: number; y: number }): Element | null {
  return underPointer();
}
