import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import type { HouseholdView } from "../household/view";
import type { Coming } from "../pictures/coming-photos";
import type { Paper, ShownRow } from "./paper";
import { rowBefore } from "./spot";

/** A row as a page draws it, or the place of a photo that takes long to come. */
export type PageRow = {
  id: string;
  parentId: string;
  /** What it's counted as among numbers. */
  number: number | null;
  /** Whether the page leaves out all the items inside it. */
  isCleared: boolean;
  /** Whether it's only the place of a photo. */
  isComing: boolean;
};

/** The rows of a page from top to bottom, with a place for each photo that takes long to come. */
export function pageRows(
  paper: Paper,
  view: HouseholdView,
  coming: readonly Coming[] = [],
): PageRow[] {
  const listed = (rows: readonly ShownRow[], parentId: string): PageRow[] => {
    let number = 0;
    const photosAfter = placesOf(comingTo(paper, parentId, coming), view, parentId, rows);
    const drawn = rows.flatMap(({ row, inside }): PageRow[] => {
      const isNumber = row.is === "line" && row.line.kind === LineKind.NUMBER;
      number = isNumber ? number + 1 : 0;
      const isCleared =
        paper.hidesDone(view) && !paper.rowsIn(view, row.id).some(({ is }) => is === "item");
      return [
        {
          id: row.id,
          parentId,
          number: isNumber ? number : null,
          isCleared,
          isComing: false,
        },
        ...listed(inside, row.id),
        ...photosAfter(row.id),
      ];
    });
    return [...photosAfter(null), ...drawn];
  };
  return listed(paper.rows(view), paper.id);
}

function comingTo(paper: Paper, parentId: string, coming: readonly Coming[]): Coming[] {
  const isShown = ({ spot }: Coming) =>
    parentId === paper.id || (spot.paper === paper && paper.unfolded.get().has(parentId));
  return coming.filter((each) => each.isLate && each.spot.parentId === parentId && isShown(each));
}

function placesOf(
  coming: readonly Coming[],
  view: HouseholdView,
  parentId: string,
  shown: readonly ShownRow[],
): (rowId: string | null) => PageRow[] {
  if (coming.length === 0) return () => [];
  const all = view.rowsIn(parentId);
  const isShown = new Set(shown.map(({ row }) => row.id));
  const placed = coming.map(({ spot, photos }) => {
    const before = rowBefore(spot, all);
    const above = all.slice(0, all.findIndex(({ id }) => id === before) + 1);
    return { photos, after: above.findLast(({ id }) => isShown.has(id))?.id ?? null };
  });
  return (rowId) =>
    placed
      .filter(({ after }) => after === rowId)
      .flatMap(({ photos }) =>
        photos.map((id) => ({ id, parentId, number: null, isCleared: false, isComing: true })),
      );
}
