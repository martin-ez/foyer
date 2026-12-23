import type { Design } from "../design/design";
import { movesAreInstant } from "../design/reduced-motion";
import { type PageParts, rowOf } from "../frame/parts";

const clearance = 24;

/** Scrolls a page until a row of it is in the middle of what shows between the bar and what covers
 *  the page's end, unless it's in sight there already. */
export function bringIntoSight(
  parts: PageParts,
  id: string,
  { edges, sizes, grow }: Pick<Design, "edges" | "sizes" | "grow">,
  { under = 0, atOnce = false }: { under?: number; atOnce?: boolean } = {},
) {
  const { scroll } = parts;
  const row = rowOf(parts, id)?.row;
  if (!scroll || !row) return;
  const [box, at] = [scroll.getBoundingClientRect(), row.getBoundingClientRect()];
  const top = box.top + edges.top + sizes.bar + grow(clearance);
  const bottom = box.bottom - Math.max(under, edges.bottom) - grow(clearance);
  if (at.top >= top && at.bottom <= bottom) return;
  const middle = (top + bottom - Math.min(at.height, bottom - top)) / 2;
  const behavior = atOnce || movesAreInstant() ? "instant" : "smooth";
  scroll.scrollTo({ top: scroll.scrollTop + at.top - middle, behavior });
}
