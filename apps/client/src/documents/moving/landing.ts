import type { Landing } from "../writing/moves";

/** A row as it lies on the page, from its top to its bottom. */
export type LaidRow = {
  id: string;
  parentId: string;
  isItem: boolean;
  top: number;
  bottom: number;
};

/** The rows someone holds, as they were when they took hold: whether they were inside an item, and
 *  whether one is a heading, which never goes inside. */
export type HeldRows = { wereInside: boolean; hasHeading: boolean };

/** Where held rows would land, and how far down the page that is. */
export type Place = Landing & { isInside: boolean; y: number };

const asideTakes = 40;

/** Where held rows would land in the page `pageId`, among its other `rows`, with a finger at `y`
 *  that went `across` to the right since it took hold: between the rows above and below it, and
 *  inside the item above when it went far enough, or when the row below is inside. Null where they
 *  can't. `lastIn` gives the last row in an item. */
export function placeFor(
  pageId: string,
  rows: readonly LaidRow[],
  { y, across }: { y: number; across: number },
  { wereInside, hasHeading }: HeldRows,
  lastIn: (itemId: string) => string | null,
): Place | null {
  const under = rows.findIndex(({ top, bottom }) => (top + bottom) / 2 > y);
  const at = under < 0 ? rows.length : under;
  const [above, below] = [rows[at - 1], rows[at]];
  if (!above) return { parentId: pageId, after: null, isInside: false, y: below?.top ?? y };
  const isInside = ({ parentId }: LaidRow) => parentId !== pageId;
  const belowIsInside = below !== undefined && isInside(below);
  if (hasHeading && belowIsInside) return null;
  const asked = (wereInside ? 1 : 0) + Math.round(across / asideTakes) > 0;
  const goesInside = !hasHeading && (asked || belowIsInside);
  if (isInside(above)) {
    return goesInside
      ? { parentId: above.parentId, after: above.id, isInside: true, y: above.bottom }
      : { parentId: pageId, after: above.parentId, isInside: false, y: above.bottom };
  }
  if (!goesInside || !above.isItem) {
    return { parentId: pageId, after: above.id, isInside: false, y: above.bottom };
  }
  const after = belowIsInside ? null : lastIn(above.id);
  return { parentId: above.id, after, isInside: true, y: above.bottom };
}
