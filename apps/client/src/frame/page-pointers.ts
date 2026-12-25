import { addPointerFollower, underPointer } from "../ipad/pointers";
import type { PointerFollower } from "./finger";

/** Hears of the fingers and the mouse anywhere on the page, until what it gives is called. */
export function followPointers(follower: PointerFollower): () => void {
  return addPointerFollower(follower);
}

/** Tells that a finger is down, which one always is as something hears that it's pressed: React
 *  Native tells it as the finger lands. */
export function followDown(tell: (isDown: boolean) => void): () => void {
  tell(true);
  return () => {};
}

/** What's at the point of the window where the finger or the mouse is. */
export function elementUnder(_: { x: number; y: number }): Element | null {
  return underPointer();
}
