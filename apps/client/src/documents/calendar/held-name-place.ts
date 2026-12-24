import type { Point } from "./grip";

const from = { left: -70, underMouse: 12, overFinger: -54 };
const clear = 8;

/** The widest a name can be on a screen `screen` wide, clear of both its sides. */
export function widestOn(screen: number): number {
  return screen - 2 * clear;
}

/** Where the top-left corner of a name `width` wide goes for the mouse, or for the finger, that's
 *  at a point: under the mouse or over the finger, and clear of both sides of a screen `screen`
 *  wide. */
export function placeOfName(
  { x, y }: Point,
  byMouse: boolean,
  { width, screen }: { width: number; screen: number },
): Point {
  const furthest = screen - clear - width;
  return {
    x: Math.max(clear, Math.min(furthest, x + from.left)),
    y: y + (byMouse ? from.underMouse : from.overFinger),
  };
}
