import { clearOfSides } from "../frame/clear-of-sides";
import type { Point } from "./grip";

const from = { left: -70, underMouse: 12, overFinger: -54 };

/** Where the top-left corner of a name `width` wide goes for the mouse, or for the finger, that's
 *  at a point: under the mouse or over the finger, and clear of both sides of a screen `screen`
 *  wide. */
export function placeOfName(
  { x, y }: Point,
  byMouse: boolean,
  sizes: { width: number; screen: number },
): Point {
  return {
    x: clearOfSides(x + from.left, sizes),
    y: y + (byMouse ? from.underMouse : from.overFinger),
  };
}
