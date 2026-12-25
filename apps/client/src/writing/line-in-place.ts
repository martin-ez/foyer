import type { Design } from "../design/design";
import { keepStill } from "../design/still-screen";
import { type PageParts, rowOf } from "../frame/parts";
import { isSeenOver } from "../moving/into-sight";

/** Where the row someone types in lies on the screen. */
export type LinePlace = { id: string; top: number };

/** Where a row of a page lies while it shows over the `under` points that are covered at the page's
 *  end, or null while it doesn't. */
export function placeOfLine(
  parts: PageParts,
  id: string,
  design: Pick<Design, "edges" | "sizes" | "grow">,
  under: number,
): LinePlace | null {
  const row = rowOf(parts, id)?.row;
  if (!row || !isSeenOver(parts, id, design, under)) return null;
  return { id, top: row.getBoundingClientRect().top };
}

/** Scrolls a page so that a row lies where it did on the screen, past the end of what's on the page
 *  if it takes that, but never past its top. Gives how far down it scrolls. */
export function keepInPlace(parts: PageParts, { id, top }: LinePlace): number {
  const { scroll, reach } = parts;
  const row = rowOf(parts, id)?.row;
  if (!scroll || !row) return 0;
  const moved = row.getBoundingClientRect().top - top;
  if (Math.abs(moved) < 1) return 0;
  const from = scroll.scrollTop;
  const to = Math.max(0, from + moved);
  const goTo = () => {
    scroll.scrollTop = to;
  };
  keepStill(scroll);
  if (to + scroll.clientHeight > scroll.scrollHeight) {
    reach.set(to + scroll.clientHeight);
    queueMicrotask(goTo);
  } else goTo();
  return to - from;
}
