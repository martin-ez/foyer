import type { DocumentRow } from "@foyer/shared";
import type { Paper } from "./paper";

/** Where pictures go in a document: in place of the row `rowId` when it's text without words, and
 *  after it otherwise. When that row has gone they go after `aboveId`, and first without either. */
export type Spot = {
  paper: Paper;
  parentId: string;
  rowId: string | null;
  aboveId: string | null;
};

/** The row that what goes at a spot comes after, among those of its document now, or null when it
 *  comes first. */
export function rowBefore({ rowId, aboveId }: Spot, rows: readonly DocumentRow[]): string | null {
  const isThere = (id: string | null) => rows.some((row) => row.id === id);
  const isFirst = rowId === null || aboveId === null;
  return [rowId, aboveId].find(isThere) ?? (isFirst ? null : (rows.at(-1)?.id ?? null));
}
