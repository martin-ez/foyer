import { useEffect, useLayoutEffect } from "react";
import { useDesign } from "../design/design";
import { movesAreInstant } from "../design/reduced-motion";
import { afterMoves } from "../design/stillness";
import { covered } from "../frame/covered";
import { type PageParts, rowOf } from "../frame/parts";
import { useStore } from "../frame/store";
import { useRead } from "../household/household-context";
import type { Paper } from "../writing/paper";
import { useSorting } from "./sorting-context";

const clearance = 24;

/** Lets a tap on a row light it while someone sorts the page, where nothing else takes a tap, and
 *  keeps the lit row in sight over the bar. Gives the row that's lit, or null. */
export function useSorts(paper: Paper, parts: PageParts): string | null {
  const sorting = useSorting();
  const { edges, sizes, grow } = useDesign();
  const id = useRead(sorting.lit, (lit) => (lit?.paper === paper ? lit.id : null));
  const under = useStore(covered);
  const isSorting = id !== null;
  useEffect(() => {
    const page = parts.scroll;
    if (!isSorting || !page) return;
    const tapped = (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const { target } = event;
      if (!(target instanceof Node)) return;
      const row = [...parts.rows.values()].find((each) => each.row?.contains(target));
      if (row) sorting.light(row.id);
    };
    page.addEventListener("click", tapped, true);
    return () => page.removeEventListener("click", tapped, true);
  }, [isSorting, parts, sorting]);
  useLayoutEffect(() => {
    if (id === null || under === 0) return;
    return afterMoves(() => {
      const { scroll } = parts;
      const row = rowOf(parts, id)?.row;
      if (!scroll || !row) return;
      const [box, lit] = [scroll.getBoundingClientRect(), row.getBoundingClientRect()];
      const top = box.top + edges.top + sizes.bar + grow(clearance);
      const bottom = box.bottom - under - grow(clearance);
      if (lit.top >= top && lit.bottom <= bottom) return;
      const middle = (top + bottom - Math.min(lit.height, bottom - top)) / 2;
      const behavior = movesAreInstant() ? "instant" : "smooth";
      scroll.scrollTo({ top: scroll.scrollTop + lit.top - middle, behavior });
    });
  }, [id, under, parts, edges, sizes, grow]);
  return id;
}
