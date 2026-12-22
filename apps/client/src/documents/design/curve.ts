import type { Curve } from "./tokens";

/** How far a move on `curve` has got once `share` of its time has gone by, both from 0 to 1. */
export function curveAt([x1, y1, x2, y2]: Curve, share: number): number {
  if (share <= 0) return 0;
  if (share >= 1) return 1;
  let low = 0;
  let high = 1;
  for (let step = 0; step < 24; step++) {
    const middle = (low + high) / 2;
    if (between(x1, x2, middle) < share) low = middle;
    else high = middle;
  }
  return between(y1, y2, (low + high) / 2);
}

function between(first: number, second: number, at: number): number {
  const left = 1 - at;
  return 3 * left * left * at * first + 3 * left * at * at * second + at * at * at;
}
