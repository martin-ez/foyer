import { useEffect, useLayoutEffect } from "react";
import { useDesign } from "../design/design";
import { afterMoves } from "../design/stillness";
import { covered } from "../frame/covered";
import type { PageParts } from "../frame/parts";
import { useStore } from "../frame/store";
import { foundLine } from "../household/found-line";
import { useRead } from "../household/household-context";
import type { Paper } from "../writing/paper";
import { bringIntoSight } from "./into-sight";
import { useSorting } from "./sorting-context";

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
    return afterMoves(() => bringIntoSight(parts, id, { edges, sizes, grow }, { under }));
  }, [id, under, parts, edges, sizes, grow]);
  return id;
}

/** Brings the line search opened a page at into sight, before the page shows when it can. Gives that
 *  line, or null. */
export function useFinds(paper: Paper, parts: PageParts): string | null {
  const { edges, sizes, grow } = useDesign();
  const id = useRead(foundLine, (at) => (at?.pageId === paper.id ? at.lineId : null));
  useLayoutEffect(() => {
    if (!id) return;
    let isOpen = true;
    queueMicrotask(() => {
      if (isOpen) bringIntoSight(parts, id, { edges, sizes, grow }, { atOnce: true });
    });
    return () => {
      isOpen = false;
    };
  }, [id, parts, edges, sizes, grow]);
  return id;
}
