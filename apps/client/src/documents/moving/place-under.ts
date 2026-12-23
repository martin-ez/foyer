import type { PageParts } from "../frame/parts";
import type { Paper } from "../writing/paper";
import { type HeldRows, type LaidRow, type Place, placeFor } from "./landing";

/** The rows of a page as they lie on the screen. */
export type PageRows = {
  paper: Paper;
  parts: PageParts;
  /** The rows of the page as they're shown, top to bottom. */
  rows: () => { id: string; parentId: string; isItem: boolean }[];
  /** The last row in an item that isn't held. */
  lastIn: (itemId: string) => string | null;
  /** How many times larger than usual everything is drawn. */
  scale: number;
};

/** Where what's held would land with the finger at `y` on the screen, after it went `across` to the
 *  right, among the rows that aren't held themselves. How far down that is counts from the top of
 *  what scrolls. */
export function placeUnder(
  { paper, parts, rows, lastIn, scale }: PageRows,
  held: HeldRows & { ids: readonly string[] },
  { y, across }: { y: number; across: number },
): Place | null {
  const isHeld = new Set(held.ids);
  const laid = rows().flatMap(({ id, parentId, isItem }): LaidRow[] => {
    const element = parts.rows.get(id)?.row;
    if (!element || isHeld.has(id) || isHeld.has(parentId)) return [];
    const { top, bottom } = element.getBoundingClientRect();
    return [{ id, parentId, isItem, top, bottom }];
  });
  const place = placeFor(paper.id, laid, { y, across: across / scale }, held, lastIn);
  return place && { ...place, y: Math.round(place.y + (parts.scroll?.scrollTop ?? 0)) };
}
