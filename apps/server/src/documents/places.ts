import type { Delete, Move, Restore } from "@foyer/shared/gen/foyer/documents/v1/document_pb";
import { RowKind } from "@foyer/shared/gen/foyer/documents/v1/row_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { type Act, inJson, refuse, waitFor, wins } from "./act";
import { keepLinkedItems } from "./lines";
import {
  type Audience,
  itemFor,
  lineFor,
  markGone,
  parentFor,
  positionIn,
  refusals,
  type StoredItem,
  type StoredLine,
  sees,
  setAtOf,
  storedItem,
  storedLine,
  wasErased,
  write,
} from "./things";

const day = 24 * 60 * 60 * 1000;

/** How long something deleted can be brought back, before it's erased. */
export const deletedLifetime = 30 * day;

/** Moves an item, with everything inside it, or a line, to a place in a document, unless a later
 *  move won. */
export function move(act: Act, change: Move): void {
  const thing = thingFor(act, change.id);
  if (!thing) return;
  const { table, row } = thing;
  if (change.parentId === row.id) refuse(insideItself);
  const parent = parentFor(act, change.parentId);
  if (isInside(act.sql, parent.id, row.id)) refuse(insideItself);
  const inBudget = [row, parent].some(({ space_kind }) => space_kind === SpaceKind.BUDGET);
  if (inBudget && parent.id !== row.parent_id) refuse(refusals.inBudget);

  const setAt = setAtOf(row);
  if (!wins(act, setAt, "place")) return;
  const staysOffTheRows = row.position === "" && change.position === "";
  write(act, table, row.id, setAt, {
    parent_id: parent.id,
    position: staysOffTheRows ? "" : positionIn(act.sql, parent.id, change.position),
  });
  if (parent.space_id !== row.space_id) changeSpace(act, thing, parent);
}

/** Deletes an item, with everything inside it, or a line, once no other device holds any of it,
 *  hiding it until it's brought back or erased. */
export function remove(act: Act, change: Delete): void {
  const thing = thingFor(act, change.id);
  if (!thing) return;
  const { items, lines } = insideOf(act.sql, thing);
  waitFor(act, [...items, ...lines]);
  for (const [table, ids] of [
    ["items", items],
    ["lines", lines],
  ] as const) {
    act.sql.exec(
      `UPDATE ${table} SET deleted_at = ?, deleted_by = ?, deletion_id = ?, seq = ?
       WHERE id ${inJson} AND deleted_at IS NULL`,
      act.now,
      act.memberId,
      act.changeId,
      act.seq,
      JSON.stringify(ids),
    );
  }
}

/** Brings back something deleted, with everything the same change deleted inside it. */
export function restore(act: Act, change: Restore): void {
  const item = storedItem(act.sql, change.id);
  const row = item ?? storedLine(act.sql, change.id);
  if (!row) {
    refuse(
      wasErased(act, change.id) ? "It was deleted too long ago to bring back." : refusals.noThing,
    );
  }
  if (!sees(act.memberId, row)) refuse(refusals.noThing);
  if (row.deleted_at === null) return;
  if (row.archived !== 0) refuse(refusals.archived);
  if (row.parent_id !== null) parentFor(act, row.parent_id);

  const { items, lines } = insideOf(
    act.sql,
    item ? { table: "items", row: item } : { table: "lines", row: row as StoredLine },
  );
  const back = (table: "items" | "lines", ids: string[]) =>
    act.sql
      .exec<{ id: string }>(
        `UPDATE ${table} SET deleted_at = NULL, deleted_by = NULL, deletion_id = NULL, seq = ?
         WHERE id ${inJson} AND deletion_id = ? RETURNING id`,
        act.seq,
        JSON.stringify(ids),
        row.deletion_id,
      )
      .toArray()
      .map(({ id }) => id);
  sendWithItems(act, back("items", items));
  for (const id of back("lines", lines)) {
    keepLinkedItems(act, storedLine(act.sql, id)?.text ?? "");
  }
}

/** Erases what was deleted `deletedLifetime` ago or before, with its ticks, occurrences, statements and
 *  ink. */
export function erase(sql: SqlStorage, now: number): void {
  const before = now - deletedLifetime;
  for (const [table, kind] of [
    ["items", RowKind.ITEM],
    ["lines", RowKind.LINE],
  ] as const) {
    sql.exec(
      `INSERT OR REPLACE INTO gone (kind, id, seq, member_id)
       SELECT ?, ${table}.id, ${table}.seq, iif(spaces.shared, NULL, spaces.owner_id)
       FROM ${table} JOIN spaces ON spaces.item_id = ${table}.space_id
       WHERE ${table}.deleted_at <= ?`,
      kind,
      before,
    );
  }
  const erased = "SELECT id FROM items WHERE deleted_at <= ?";
  sql.exec(
    `DELETE FROM strokes WHERE drawing_id IN (SELECT id FROM drawings WHERE item_id IN (${erased}))`,
    before,
  );
  for (const table of [
    "ticks",
    "last_ticks",
    "occurrences",
    "budget_items",
    "debt_statements",
    "drawings",
  ]) {
    sql.exec(`DELETE FROM ${table} WHERE item_id IN (${erased})`, before);
  }
  sql.exec("DELETE FROM items WHERE deleted_at <= ?", before);
  sql.exec("DELETE FROM lines WHERE deleted_at <= ?", before);
}

const insideItself = "Something can't go inside itself.";

type Found = { table: "items"; row: StoredItem } | { table: "lines"; row: StoredLine };

function thingFor(act: Act, id: string): Found | null {
  if (!storedItem(act.sql, id)) {
    const line = lineFor(act, id);
    return line && { table: "lines", row: line };
  }
  const item = itemFor(act, id);
  if (item?.parent_id === null) refuse(refusals.spaceStays);
  return item && { table: "items", row: item };
}

function insideOf(sql: SqlStorage, { table, row }: Found): { items: string[]; lines: string[] } {
  const inside = itemsInside(sql, row.id);
  const lines = sql
    .exec<{ id: string }>(`SELECT id FROM lines WHERE parent_id ${inJson}`, JSON.stringify(inside))
    .toArray()
    .map(({ id }) => id);
  if (table === "items") return { items: inside, lines };
  return { items: inside.filter((id) => id !== row.id), lines: [row.id, ...lines] };
}

function itemsInside(sql: SqlStorage, id: string): string[] {
  return sql
    .exec<{ id: string }>(
      `WITH RECURSIVE inside (id) AS (
         SELECT ? UNION SELECT items.id FROM items JOIN inside ON items.parent_id = inside.id
       ) SELECT id FROM inside`,
      id,
    )
    .toArray()
    .map((item) => item.id);
}

function isInside(sql: SqlStorage, id: string, outerId: string): boolean {
  for (let at: string | null = id; at !== null; at = storedItem(sql, at)?.parent_id ?? null) {
    if (at === outerId) return true;
  }
  return false;
}

function changeSpace(act: Act, thing: Found, to: Audience & { space_id: string }): void {
  const { sql, seq } = act;
  const { items, lines } = insideOf(sql, thing);
  for (const [table, ids] of [
    ["items", items],
    ["lines", lines],
  ] as const) {
    sql.exec(
      `UPDATE ${table} SET space_id = ?, seq = ? WHERE id ${inJson}`,
      to.space_id,
      seq,
      JSON.stringify(ids),
    );
  }
  const inItems = JSON.stringify(items);
  sql.exec(`UPDATE drawings SET space_id = ? WHERE item_id ${inJson}`, to.space_id, inItems);
  sendWithItems(act, items);
  if (thing.row.shared !== 0 && to.shared === 0) {
    markGone(act, RowKind.ITEM, items, to, { butOwner: true });
    markGone(act, RowKind.LINE, lines, to, { butOwner: true });
  }
}

function sendWithItems(act: Act, items: string[]): void {
  for (const table of ["ticks", "occurrences", "debt_statements", "drawings"]) {
    act.sql.exec(
      `UPDATE ${table} SET seq = ? WHERE item_id ${inJson}`,
      act.seq,
      JSON.stringify(items),
    );
  }
}
