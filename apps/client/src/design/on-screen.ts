/** How far to move something `width` wide, whose left end is `left` across a screen `screen`
 *  wide, to keep its right end `edge` inside the screen's: left only, and never past `edge` in
 *  from the screen's left, so it never moves at all when it already starts that near it. */
export function shiftOntoScreen(left: number, width: number, screen: number, edge: number): number {
  const over = left + width - (screen - edge);
  if (over <= 0) return 0;
  return Math.max(-over, Math.min(0, edge - left));
}

/** Which side of a line a menu opens on, and how far it then moves down, or up when less than 0,
 *  to stay on the screen. */
export type BesideLine = { side: "below" | "above"; shift: number };

/** Where a menu `height` tall opens from a line `line` tall whose foot lies at `foot`, `gap` from it,
 *  to lie between `top` and `bottom`: on the side it `was` on or below while it fits there, else on
 *  the side that fits or has more room, moved only as far as it then needs to stay on the screen. */
export function besideLine({
  foot,
  line,
  height,
  gap,
  top,
  bottom,
  was = "below",
}: {
  foot: number;
  line: number;
  height: number;
  gap: number;
  top: number;
  bottom: number;
  was?: BesideLine["side"];
}): BesideLine {
  const starts = { below: foot + gap, above: foot - line - gap - height };
  const fits = (side: BesideLine["side"]) => starts[side] >= top && starts[side] + height <= bottom;
  const other = was === "below" ? "above" : "below";
  if (fits(was)) return { side: was, shift: 0 };
  if (fits(other)) return { side: other, shift: 0 };
  const side = bottom - starts.below >= starts.above + height - top ? "below" : "above";
  const start = starts[side];
  return { side, shift: Math.max(top, Math.min(start, bottom - height)) - start };
}
