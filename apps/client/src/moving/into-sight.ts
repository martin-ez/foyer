import type { Design } from "../design/design";
import { movesAreInstant } from "../design/reduced-motion";
import { type PageParts, rowOf } from "../frame/parts";

const clearance = 24;

type Sizes = Pick<Design, "edges" | "sizes" | "grow">;

/** Scrolls a page until a row of it is in the middle of what shows between the bar and what covers
 *  the page's end, unless it's in sight there already. */
export function bringIntoSight(
  parts: PageParts,
  id: string,
  { edges, sizes, grow }: Sizes,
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
  scroll.scrollBy({ top: at.top - middle, behavior });
}

/** Whether a row of a page shows, even in part, between the bar and the `under` points that are
 *  covered at the page's end. */
export function isSeenOver(
  parts: PageParts,
  id: string,
  { edges, sizes }: Sizes,
  under: number,
): boolean {
  const row = rowOf(parts, id)?.row;
  if (!parts.scroll || !row) return false;
  const [box, at] = [parts.scroll.getBoundingClientRect(), row.getBoundingClientRect()];
  return at.bottom > box.top + edges.top + sizes.bar && at.top < box.bottom - under;
}
