import { clearOfSides, lowestOn } from "../frame/clear-of-sides";
import type { Point } from "./grip";

type Size = { width: number; height: number };

const from = { left: -70, underMouse: 12, overFinger: -54 };

/** Where the top-left corner of the `name` of what's held goes for the mouse, or for the finger,
 *  that's at a point: under the mouse, clear of the foot of the `screen`, or over the finger, and
 *  clear of both sides. */
export function placeOfName(
  { x, y }: Point,
  byMouse: boolean,
  { name, screen }: { name: Size; screen: Size },
): Point {
  return {
    x: clearOfSides(x + from.left, { width: name.width, screen: screen.width }),
    y: byMouse
      ? Math.min(y + from.underMouse, lowestOn(screen.height, name.height))
      : y + from.overFinger,
  };
}
