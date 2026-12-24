import { type Line, LineKind } from "../gen/foyer/documents/v1/line_pb";
import { positionsInOrder } from "../order";
import { type ChangeValue, change, type DocumentRow } from "./actions";
import type { DocumentRows } from "./writing";

/** The rows that move along with one of a document, itself included: a heading takes what's under
 *  it, up to the next heading of its size or larger. */
export function movesAlong(rows: readonly DocumentRow[], id: string): string[] {
  const index = rows.findIndex((row) => row.id === id);
  const size = headingSize(rows[index]);
  if (size === 0) return index < 0 ? [] : [id];
  const below = rows.slice(index + 1);
  const end = below.findIndex((row) => headingSize(row) >= size);
  return [id, ...(end < 0 ? below : below.slice(0, end)).map((row) => row.id)];
}

/** Whether a row is a heading, of either size. */
export function isHeading(row: DocumentRow): boolean {
  return headingSize(row) > 0;
}

/** Moves rows to a place in a document, one after another in the order given: after another row, or
 *  at its start for null. They can come from other documents, and bring what's inside them. Gives no
 *  changes when they're there already. */
export function moveRows(
  { id: parentId, rows }: DocumentRows,
  ids: readonly string[],
  after: string | null,
): ChangeValue[] {
  const moved = new Set(ids);
  let ordered: Place[] = rows.filter(({ id }) => !moved.has(id)).map(placeOf);
  const start = ordered.findIndex(({ id }) => id === after) + 1;
  const wanted = [
    ...ordered.slice(0, start).map(({ id }) => id),
    ...ids,
    ...ordered.slice(start).map(({ id }) => id),
  ];
  const isThere =
    wanted.length === rows.length && rows.every(({ id }, index) => id === wanted[index]);
  if (isThere) return [];
  const positions = new Map<string, string>();
  ids.forEach((id, index) => {
    const at = start + index;
    ordered = [...ordered.slice(0, at), { id, position: "" }, ...ordered.slice(at)];
    const placed = positionsInOrder(ordered, id);
    for (const [each, position] of placed) positions.set(each, position);
    ordered = ordered.map((each) => ({ ...each, position: placed.get(each.id) ?? each.position }));
  });
  return [...positions].map(([id, position]) =>
    change({ case: "move", value: { id, parentId, position } }),
  );
}

/** Moves rows, with everything inside them, to the end of a document, such as another space. */
export function moveRowsToEnd(document: DocumentRows, ids: readonly string[]): ChangeValue[] {
  const last = document.rows.filter(({ id }) => !ids.includes(id)).at(-1);
  return moveRows(document, ids, last?.id ?? null);
}

/** Moves rows of a document one row up or down, all together, past those that are `shown`. Gives no
 *  changes at its start or its end. */
export function stepRows(
  document: DocumentRows,
  ids: readonly string[],
  way: "up" | "down",
  shown = document.rows,
): ChangeValue[] {
  const step = stepOf(shown, ids, way);
  const inOrder = document.rows.filter(({ id }) => ids.includes(id)).map(({ id }) => id);
  return step ? moveRows(document, inOrder, step.after) : [];
}

/** Where rows go when they move one row up or down, all together: which they are, in order, and the
 *  row they go after, or null for the start. Null when they're at the start or the end already. */
export function stepOf(
  rows: readonly DocumentRow[],
  ids: readonly string[],
  way: "up" | "down",
): { ids: string[]; after: string | null } | null {
  const inOrder = rows.filter(({ id }) => ids.includes(id)).map(({ id }) => id);
  const first = rows.findIndex(({ id }) => id === inOrder[0]);
  const last = rows.findIndex(({ id }) => id === inOrder.at(-1));
  if (way === "down") {
    const next = rows[last + 1];
    return next ? { ids: inOrder, after: next.id } : null;
  }
  return first > 0 ? { ids: inOrder, after: rows[first - 2]?.id ?? null } : null;
}

type Place = { id: string; position: string };

const placeOf = ({ id, position }: DocumentRow): Place => ({ id, position });

const headingSizes: Partial<Record<Line["kind"], number>> = {
  [LineKind.SMALL_HEADING]: 1,
  [LineKind.HEADING]: 2,
};

function headingSize(row: DocumentRow | undefined): number {
  return row?.is === "line" ? (headingSizes[row.line.kind] ?? 0) : 0;
}
