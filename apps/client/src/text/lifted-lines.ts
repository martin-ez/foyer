import { type Line, type LineRules, landingDepths, liftedWith } from "./lines";

/** A line as it's laid out among the others, in the lines' points from the top of the first: its
 *  top, with the space above it, and its bottom. */
export type LaidOutLine = { top: number; bottom: number };

/** Where lines lifted off the others would land: in the gap before the `to`th of the others, or
 *  after them all, `depth` steps in; away from them, where the place puts them; or nowhere, as
 *  over the spaces they're carried to. */
export type LineLanding = { to: number; depth: number } | "away" | "nowhere";

/** A point, in the lines' points. */
export type LinePoint = { x: number; y: number };

/** Where the line `lineId`, lifted with what's under it from where it's laid out and moved `by` this
 *  far since, lands among the other lines: past each line whose middle it has moved past, as the
 *  others close up behind it, at the depth nearest its own moved `step`s along, of those it can
 *  take there. A gap it can't land in at all gives way to the nearest it can. */
export function landingAmong(
  lines: readonly Line[],
  rules: LineRules,
  laidOut: readonly LaidOutLine[],
  lineId: string,
  by: LinePoint,
  step: number,
): { to: number; depth: number } | null {
  const lifted = liftedWith(lines, lineId);
  const head = lifted && lines[lifted.first];
  const top = lifted && laidOut[lifted.first]?.top;
  const bottom = lifted && laidOut[lifted.end - 1]?.bottom;
  if (!lifted || !head || top == null || bottom == null) return null;
  const room = bottom - top;
  const at = top + by.y;
  const gapTops: number[] = [];
  let near = 0;
  let restBottom = 0;
  laidOut.forEach((line, index) => {
    if (index >= lifted.first && index < lifted.end) return;
    const closed = index >= lifted.end ? room : 0;
    gapTops.push(line.top - closed);
    restBottom = line.bottom - closed;
    if ((line.top + line.bottom) / 2 - closed < at) near += 1;
  });
  gapTops.push(gapTops.length === 0 ? 0 : restBottom);
  let best: { to: number; depth: number } | null = null;
  let bestOff = Number.POSITIVE_INFINITY;
  gapTops.forEach((gapTop, to) => {
    const off = to === near ? -1 : Math.abs(gapTop - at);
    if (off >= bestOff) return;
    const depths = landingDepths(lines, rules, lineId, to);
    if (!depths) return;
    const wanted = head.depth + Math.round(by.x / step);
    best = { to, depth: Math.max(depths.least, Math.min(wanted, depths.most)) };
    bestOff = off;
  });
  return best;
}

/** While the lines from `first` to just before `end` are lifted off the others: how far down each
 *  other line moves, closing up behind them and parting where they'd `land`, by index, and how far
 *  down from where they lay they land among the others, or null where they land elsewhere. */
export function partedLines(
  laidOut: readonly LaidOutLine[],
  lifted: { first: number; end: number },
  land: LineLanding,
): { shifts: readonly number[]; lands: number | null } {
  const top = laidOut[lifted.first]?.top ?? 0;
  const room = (laidOut[lifted.end - 1]?.bottom ?? top) - top;
  const to = typeof land === "object" ? land.to : null;
  let rest = 0;
  let lands: number | null = to === null ? null : 0;
  let restBottom = 0;
  const shifts = laidOut.map((line, index) => {
    if (index >= lifted.first && index < lifted.end) return 0;
    const closed = index >= lifted.end ? -room : 0;
    if (rest === to) lands = line.top + closed - top;
    restBottom = line.bottom + closed;
    const parted = to !== null && rest >= to ? room : 0;
    rest += 1;
    return closed + parted;
  });
  if (to !== null && to >= rest) lands = rest === 0 ? 0 : restBottom - top;
  return { shifts, lands };
}
