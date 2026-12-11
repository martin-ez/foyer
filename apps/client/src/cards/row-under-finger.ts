/** How fast, in points a second, a finger at `x` carries the row on, negative leftward: from
 *  `within` points of an edge of a screen `across` wide, or nearer it than `heldAt`, where it took
 *  hold, faster the closer it is, up to `fastest` at the edge. */
export function edgeSpeed(
  x: number,
  heldAt: number,
  across: number,
  { within, fastest }: { within: number; fastest: number },
): number {
  const left = Math.min(within, heldAt);
  const right = Math.min(within, across - heldAt);
  if (left > 0 && x < left) return -fastest * Math.min(1, (left - x) / left);
  if (right > 0 && x > across - right) {
    return fastest * Math.min(1, (x - (across - right)) / right);
  }
  return 0;
}

/** A row of `count` cards, each `width` points wide and lying over the one before by `overlap`,
 *  the first starting `start` points from the screen's left edge; the card at `up` is the one a
 *  finger points at now, or none is at -1. */
export type OverlappingRow = {
  start: number;
  width: number;
  overlap: number;
  count: number;
  up: number;
};

/** Which card of `row` a finger `x` points from the screen's left edge is on, whatever its height:
 *  the one whose edge shows there, as each card lies over the one before, keeping to the card
 *  pointed at until the finger is `grace` points past its edges; or -1 beside the row. */
export function cardUnder(
  x: number,
  { start, width, overlap, count, up }: OverlappingRow,
  grace = 0,
): number {
  const step = width - overlap;
  const leftOf = (index: number) => start + index * step;
  const rightOf = (index: number) =>
    index === count - 1 ? leftOf(index) + width : leftOf(index + 1);
  if (up >= 0 && up < count && x >= leftOf(up) - grace && x < rightOf(up) + grace) return up;
  if (count === 0 || x < start || x >= rightOf(count - 1)) return -1;
  return Math.min(Math.floor((x - start) / step), count - 1);
}

/** The card nearest to where a row of `count` cards lies, `at` cards along it. */
export function nearestCard(at: number, count: number): number {
  return Math.min(Math.max(Math.round(at), 0), Math.max(count - 1, 0));
}
