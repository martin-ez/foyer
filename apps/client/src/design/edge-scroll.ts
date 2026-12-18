import { dragScroll } from "./tokens";

/** The part of a list that shows, from its `top` to its `bottom`, in the window's points. */
export type Shown = { top: number; bottom: number };

/** How far in from the top and from the bottom of `shown`, the part of a list that shows, a finger
 *  dragging something scrolls the list: `edge`, or a quarter of a short list. */
export function edgeReach(shown: Shown, edge = dragScroll.edge): number {
  return Math.max(0, Math.min(edge, (shown.bottom - shown.top) / 4));
}

/** How fast a list scrolls by itself under a finger dragging something `at` this height, as a
 *  share of the fastest: up, below 0, within `edgeReach` of the top of `shown` or above it, and
 *  down, above 0, near or below its bottom, faster the nearer. */
export function towardsEdge(at: number, shown: Shown, edge = dragScroll.edge): number {
  const reach = edgeReach(shown, edge);
  if (reach <= 0) return 0;
  const fromTop = at - shown.top;
  if (fromTop < reach) return -Math.min(1, (reach - fromTop) / reach);
  const fromBottom = shown.bottom - at;
  if (fromBottom < reach) return Math.min(1, (reach - fromBottom) / reach);
  return 0;
}

/** How far a list scrolled `scrolled` points down, of `most` it can, is scrolled after `elapsed`
 *  milliseconds while a finger drags something `at` this height in the window: towards the edge of
 *  `shown` it's near, as `towardsEdge` says, stopping at either end. */
export function listScrolled({
  at,
  shown,
  scrolled,
  most,
  elapsed,
}: {
  at: number;
  shown: Shown;
  scrolled: number;
  most: number;
  elapsed: number;
}): number {
  const towards = towardsEdge(at, shown);
  const next = scrolled + towards * dragScroll.fastest * elapsed;
  if (towards < 0) return Math.min(scrolled, Math.max(0, next));
  if (towards > 0) return Math.max(scrolled, Math.min(most, next));
  return scrolled;
}
