import { useEffect } from "react";
import { useDesign } from "../design/design";
import { useColumn } from "../frame/column";
import { openThings } from "../frame/open-things";
import type { PageParts } from "../frame/parts";
import { question } from "../frame/questions";
import { useHousehold } from "../household/household-context";
import { useEditor } from "../writing/editor-context";
import type { Paper } from "../writing/paper";
import { followDrops } from "./drops";
import { followHolds, type HoursForList } from "./hold";
import { useHolding } from "./holding-context";
import type { PageRows } from "./place-under";
import { useSorting } from "./sorting-context";

/** Keeps a finger that rests on a row from picking its words, as a browser would, for a view around
 *  rows that can be held. */
export const heldNotPicked = { userSelect: "none", WebkitTouchCallout: "none" } as object;

/** Lets someone take hold of the rows of a page while nothing else is open: a row they rest on
 *  lifts, and letting go of it where it is chooses it. Pictures dragged from outside Foyer drop
 *  between them. A list whose `hours` can show in its place has its rows go there too. */
export function useHolds(paper: Paper, parts: PageParts, hours: HoursForList | null = null) {
  const holding = useHolding();
  const editor = useEditor();
  const household = useHousehold();
  const { edges, sizes, scale } = useDesign();
  const sorting = useSorting();
  const isBeside = useColumn() !== null;
  const top = edges.top + sizes.bar;
  useEffect(() => {
    const page: PageRows = {
      paper,
      parts,
      scale,
      rows: () => {
        const opened = parts.opened.get()?.id;
        const rows = paper.landingRows(household.view.get());
        return rows.map((row) => (row.id === opened ? { ...row, isItem: false } : row));
      },
      lastIn: (itemId) => {
        const isHeld = (id: string) => holding.held.get()?.ids.includes(id);
        const rows = paper.rowsIn(household.view.get(), itemId);
        return rows.findLast(({ id }) => !isHeld(id))?.id ?? null;
      },
    };
    const isInSight = () => hours?.areShown() !== true;
    const stops = [
      followHolds({
        ...page,
        holding,
        top,
        isBeside,
        hours,
        canTake: () => isInSight() && question.get() === null && sorting.lit.get() === null,
        stopTyping: () => editor.stop(),
        isFree: () =>
          isInSight() &&
          editor.on.get() === null &&
          question.get() === null &&
          (holding.chosen.get() !== null || openThings.open.get().length === 0),
      }),
      followDrops(page, holding, ({ parentId, after }, files) => {
        editor.pictures.add({ paper, parentId, rowId: after, aboveId: null }, files);
      }),
    ];
    return () => {
      for (const stop of stops) stop();
    };
  }, [paper, parts, hours, holding, sorting, editor, household, scale, top, isBeside]);
}
