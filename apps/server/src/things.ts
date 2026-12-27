import {
  isId,
  isPosition,
  newId,
  positionAtEnd,
  textOf,
  titleAndRest,
  type WhenValue,
  whenProblem,
} from "@foyer/shared";
import type { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import type { RepeatFrom, When } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { RowKind } from "@foyer/shared/gen/foyer/documents/v1/row_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import {
  type Act,
  finds,
  first,
  insert,
  refuse,
  refuseFor,
  type SetAt,
  update,
  waitFor,
} from "./act";

/** Why changes to items and lines are refused. */
export const refusals = {
  noThing: "There's no such item or line.",
  archived: "This space is archived. Restore it to change it.",
  parentDeleted: "What it was in is deleted. Bring that back first.",
  spaceStays: "A space isn't something in a document.",
  inBudget: "Only budget items, and lines in their documents, go in the Budget.",
  inHabits: "Only habits go in Habits, and they stay there.",
  puzzleStays: "The daily puzzle can't be changed. Solving it is what ticks it.",
} as const;

/** Who sees a space: everyone, or only its owner. */
export type Audience = { shared: number; owner_id: string | null };

type InSpace = Audience & { space_id: string; space_kind: SpaceKind; archived: number };

type Thing = InSpace & {
  id: string;
  position: string;
  created_by: string;
  created_at: number;
  deleted_at: number | null;
  deletion_id: string | null;
  set_at: string;
};

/** An item as it's stored, with what its space says about it. */
export type StoredItem = Thing & {
  parent_id: string | null;
  title: string;
  task: number;
  starts: string;
  ends: string;
  time_zone: string;
  repeat: string;
  repeat_from: RepeatFrom;
  series_id: string;
  occurrence: string;
  icon: string;
  google_description: string;
  is_puzzle: number;
};

/** A line as it's stored, with what its space says about it. */
export type StoredLine = Thing & {
  parent_id: string;
  kind: LineKind;
  text: string;
  budget_kind: BudgetKind;
};

const spaceColumns =
  "spaces.kind AS space_kind, spaces.shared, spaces.owner_id, spaces.archived AS archived";

/** An item, deleted or not, whoever sees it, or null when there's none. */
export function storedItem(sql: SqlStorage, id: string): StoredItem | null {
  return first<StoredItem>(
    sql,
    `SELECT items.*, ${spaceColumns}, habits.puzzle_of IS NOT NULL AS is_puzzle
     FROM items JOIN spaces ON spaces.item_id = items.space_id
     LEFT JOIN habits ON habits.item_id = items.id WHERE items.id = ?`,
    id,
  );
}

/** A line, deleted or not, whoever sees it, or null when there's none. */
export function storedLine(sql: SqlStorage, id: string): StoredLine | null {
  return first<StoredLine>(
    sql,
    `SELECT lines.*, ${spaceColumns} FROM lines JOIN spaces ON spaces.item_id = lines.space_id
     WHERE lines.id = ?`,
    id,
  );
}

/** Whether a member sees what's in a space. */
export function sees(memberId: string, { shared, owner_id }: Audience): boolean {
  return shared !== 0 || owner_id === memberId;
}

/** Whether an item is a habit: one directly in a member's Habits. */
export function isHabit(item: StoredItem): boolean {
  return item.space_kind === SpaceKind.HABITS && item.parent_id === item.space_id;
}

/** Whether an item is a member's Habits, which hold only habits. */
export function isHabits(item: StoredItem): boolean {
  return item.space_kind === SpaceKind.HABITS && item.parent_id === null;
}

/** The item a change is to, or null when it's deleted, which leaves the change with no effect. A
 *  line with its id, such as one an item turned back into, becomes the item again. Refuses one the
 *  member can't see, one in an archived space unless `inArchived`, and the daily puzzle unless
 *  `puzzleToo`. */
export function itemFor(
  act: Act,
  id: string,
  { inArchived = false, puzzleToo = false }: { inArchived?: boolean; puzzleToo?: boolean } = {},
): StoredItem | null {
  const item = storedItem(act.sql, id);
  if (item) {
    const found = usable(act, item, inArchived);
    if (found && !puzzleToo) refusePuzzle(found);
    return found;
  }
  const line = storedLine(act.sql, id);
  if (line) {
    const found = usable(act, line, inArchived);
    return found && lineAsItem(act, found);
  }
  if (wasErased(act, id)) return null;
  return refuse(refusals.noThing);
}

/** Refuses a member's daily puzzle, which stays as the household made it. */
export function refusePuzzle(item: StoredItem): void {
  if (item.is_puzzle !== 0) refuse(refusals.puzzleStays);
}

/** The line a change is to, or null when it's deleted or has turned into an item, which leaves the
 *  change with no effect. Refuses one the member can't see, or in an archived space. */
export function lineFor(act: Act, id: string): StoredLine | null {
  const line = storedLine(act.sql, id);
  if (line) return usable(act, line, false);
  const item = storedItem(act.sql, id);
  if ((item && sees(act.memberId, item)) || (!item && wasErased(act, id))) return null;
  return refuse(refusals.noThing);
}

/** The item something goes in, as `itemFor` finds it, refusing one that's deleted. */
export function parentFor(act: Act, id: string): StoredItem {
  return itemFor(act, id) ?? refuse(refusals.parentDeleted);
}

/** Refuses an id for a new item or line that isn't one, or that one has had. */
export function refuseUsedId(act: Act, id: string): void {
  if (!isId(id)) refuse("A new item's or line's id must be a UUID version 7.");
  const used = finds(
    act.sql,
    `SELECT 1 FROM items WHERE id = ?1 UNION ALL SELECT 1 FROM lines WHERE id = ?1
     UNION ALL SELECT 1 FROM gone WHERE kind IN (${RowKind.ITEM}, ${RowKind.LINE}) AND id = ?1`,
    id,
  );
  if (used) refuse("An item or a line with this id already exists.");
}

/** The position a device asked for, or for none, one at the end of a document. */
export function positionIn(sql: SqlStorage, parentId: string, position: string): string {
  if (position !== "") {
    if (isPosition(position)) return position;
    refuse("A position is made of 0-9, A-Z and a-z, doesn't end in 0, and is at most 1,000 long.");
  }
  const { last } = sql
    .exec<{ last: string }>(
      `SELECT max(
         (SELECT coalesce(max(position), '') FROM items WHERE parent_id = ?1),
         (SELECT coalesce(max(position), '') FROM lines WHERE parent_id = ?1)
       ) AS last`,
      parentId,
    )
    .one();
  return positionAtEnd([last]);
}

/** When an item is, or null without a date. */
export function whenOf(item: Pick<StoredItem, "starts" | "ends" | "time_zone">): WhenValue | null {
  if (item.starts === "") return null;
  return { starts: item.starts, ends: item.ends, timeZone: item.time_zone };
}

/** When a change says something is, or null for no date, refusing one that can't be. */
export function whenIn(when: When | undefined): WhenValue | null {
  if (!when) return null;
  const { starts, ends, timeZone } = when;
  const value = { starts, ends, timeZone };
  refuseFor(whenProblem(value));
  return value;
}

/** The columns that hold when an item is. */
export function whenColumns(when: WhenValue | null) {
  return {
    starts: when?.starts ?? "",
    ends: when?.ends ?? "",
    time_zone: when?.timeZone ?? "",
  };
}

/** Writes some of an item's or a line's columns, as part of the change being applied. */
export function write(
  act: Act,
  table: "items" | "lines",
  id: string,
  setAt: SetAt,
  values: Record<string, SqlStorageValue>,
): void {
  update(act.sql, table, id, { ...values, set_at: JSON.stringify(setAt), seq: act.seq });
}

/** When each value of a thing was last set. */
export function setAtOf(thing: { set_at: string }): SetAt {
  return JSON.parse(thing.set_at) as SetAt;
}

/** Tells the devices of everyone who sees a space that these are gone, or with `butOwner`, of
 *  everyone but its owner. */
export function markGone(
  act: Act,
  kind: RowKind,
  ids: readonly string[],
  audience: Audience,
  { butOwner = false }: { butOwner?: boolean } = {},
): void {
  if (ids.length === 0) return;
  const memberId = butOwner || !audience.shared ? audience.owner_id : null;
  act.sql.exec(
    `INSERT OR REPLACE INTO gone (kind, id, seq, member_id, all_but)
     SELECT ?, value, ?, ?, ? FROM json_each(?)`,
    kind,
    act.seq,
    memberId,
    butOwner ? 1 : 0,
    JSON.stringify(ids),
  );
}

/** Turns a line into an item with the same id, in the same place, once no other device holds it. */
export function turnLineIntoItem(act: Act, line: StoredLine, title: string, task: boolean): void {
  if (line.kind === LineKind.PICTURE) refuse("A picture can't turn into an item.");
  if (line.space_kind === SpaceKind.BUDGET) refuse(refusals.inBudget);
  waitFor(act, [line.id]);
  act.sql.exec("DELETE FROM lines WHERE id = ?", line.id);
  markGone(act, RowKind.LINE, [line.id], line);
  insert(act.sql, "items", { ...placeOf(line), title, task: task ? 1 : 0, seq: act.seq });
}

/** Turns an item into a line of text that says its title, with the same id, in the same place. */
export function turnItemIntoLine(act: Act, item: StoredItem): void {
  act.sql.exec("DELETE FROM occurrences WHERE item_id = ?", item.id);
  act.sql.exec("DELETE FROM items WHERE id = ?", item.id);
  markGone(act, RowKind.ITEM, [item.id], item);
  insert(act.sql, "lines", {
    ...placeOf(item),
    kind: LineKind.TEXT,
    text: textOf(item.title.replace(/\s*[\n\r]+\s*/g, " ")),
    seq: act.seq,
  });
}

function usable<Found extends Thing>(act: Act, thing: Found, inArchived: boolean): Found | null {
  if (!sees(act.memberId, thing)) refuse(refusals.noThing);
  if (thing.deleted_at !== null) return null;
  if (thing.archived !== 0 && !inArchived) refuse(refusals.archived);
  return thing;
}

function lineAsItem(act: Act, line: StoredLine): StoredItem | null {
  const { title, inside } = titleAndRest(line.text, "all");
  turnLineIntoItem(act, line, title, false);
  if (inside !== "") {
    insert(act.sql, "lines", {
      id: newId(),
      parent_id: line.id,
      space_id: line.space_id,
      position: positionAtEnd([]),
      kind: LineKind.TEXT,
      text: inside,
      created_by: act.memberId,
      created_at: act.at,
      seq: act.seq,
    });
  }
  return storedItem(act.sql, line.id);
}

function placeOf(thing: StoredItem | StoredLine) {
  const { id, parent_id, space_id, position, created_by, created_at } = thing;
  const { place } = setAtOf(thing);
  const set_at = JSON.stringify(place ? { place } : {});
  return { id, parent_id, space_id, position, created_by, created_at, set_at };
}

/** Whether an item or a line the member saw is gone for good. */
export function wasErased(act: Act, id: string): boolean {
  return finds(
    act.sql,
    `SELECT 1 FROM gone WHERE kind IN (${RowKind.ITEM}, ${RowKind.LINE}) AND id = ?
       AND (member_id IS NULL OR (member_id = ?) != all_but)`,
    id,
    act.memberId,
  );
}
