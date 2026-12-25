import { useEffect, useLayoutEffect } from "react";
import { useDesign } from "../design/design";
import type { PageParts } from "../frame/parts";
import { leaveTaps } from "../frame/taken-finger";
import { foundLine } from "../household/found-line";
import { useRead } from "../household/household-context";
import type { Paper } from "../writing/paper";
import { bringIntoSight } from "./into-sight";
import { useSorting } from "./sorting-context";

/** Lets a tap on a row light it while someone sorts the page, where nothing else takes a tap. Gives
 *  the row that's lit, or null. */
export function useSorts(paper: Paper, parts: PageParts): string | null {
  const sorting = useSorting();
  const id = useRead(sorting.lit, (lit) => (lit?.paper === paper ? lit.id : null));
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
    const leaves = leaveTaps(page, () => true);
    return () => {
      page.removeEventListener("click", tapped, true);
      leaves();
    };
  }, [isSorting, parts, sorting]);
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
