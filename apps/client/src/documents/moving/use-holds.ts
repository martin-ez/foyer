import { useEffect } from "react";
import { useDesign } from "../design/design";
import { openThings } from "../frame/open-things";
import type { PageParts } from "../frame/parts";
import { question } from "../frame/questions";
import { useHousehold } from "../household/household-context";
import { useEditor } from "../writing/editor-context";
import type { Paper } from "../writing/paper";
import { followHolds } from "./hold";
import { useHolding } from "./holding-context";

/** Lets someone take hold of the rows of a page while nothing else is open: a row they rest on
 *  lifts, and letting go of it where it is chooses it. */
export function useHolds(paper: Paper, parts: PageParts) {
  const holding = useHolding();
  const editor = useEditor();
  const household = useHousehold();
  const { edges, sizes, scale } = useDesign();
  const top = edges.top + sizes.bar;
  useEffect(() => {
    const rowsIn = (id: string) => household.view.get().rowsIn(id);
    return followHolds({
      paper,
      parts,
      holding,
      scale,
      top,
      isFree: () =>
        editor.on.get() === null &&
        question.get() === null &&
        (holding.chosen.get() !== null || openThings.open.get().length === 0),
      rows: () =>
        paper.rows(household.view.get()).flatMap((each) =>
          [each, ...each.inside].map(({ row, parentId }) => ({
            id: row.id,
            parentId,
            isItem: row.is === "item",
          })),
        ),
      lastIn: (itemId) => {
        const isHeld = (id: string) => holding.held.get()?.ids.includes(id);
        return rowsIn(itemId).findLast(({ id }) => !isHeld(id))?.id ?? null;
      },
    });
  }, [paper, parts, holding, editor, household, scale, top]);
}
