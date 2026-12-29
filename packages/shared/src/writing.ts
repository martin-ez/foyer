import {
  type ChangeValue,
  change,
  type DocumentRow,
  type ItemHolds,
  newRow,
  placeAfter,
  textInside,
  titleAndRest,
  turnIntoItem,
  turnsIntoText,
} from "./actions";
import type { Item } from "./gen/foyer/documents/v1/item_pb";
import { type Line, LineKind } from "./gen/foyer/documents/v1/line_pb";
import { newId } from "./id";
import { limitTitle } from "./item";
import { moveRows, moveRowsToEnd } from "./moving";
import { joinTexts, plainText, textFrom, textLimit } from "./text";

/** What a row of words can be: a kind of line, or a task. */
export type RowKind = Exclude<LineKind, LineKind.UNSPECIFIED | LineKind.PICTURE> | "task";

/** A document, with its rows in order. */
export type DocumentRows = { id: string; rows: readonly DocumentRow[] };

/** A picture's files, by the id they're sent with, and its size in pixels. */
export type PictureValue = { pictureId: string; width: number; height: number };

/** Changes that end with someone writing in the row `id`. */
export type Written = { id: string; changes: ChangeValue[] };

const typedStarts: readonly [RegExp, RowKind][] = [
  [/^\[ ?\] /, "task"],
  [/^# /, LineKind.HEADING],
  [/^## /, LineKind.SMALL_HEADING],
  [/^- /, LineKind.BULLET],
  [/^1\. /, LineKind.NUMBER],
];

/** What a line of text turns into for the way it starts, as "- " starts a bullet and "[] " a task,
 *  with the words after that, or null when it starts like any other. */
export function typedStart(text: string): { kind: RowKind; text: string } | null {
  const words = plainText(text);
  for (const [start, kind] of typedStarts) {
    const typed = start.exec(words)?.[0];
    if (typed) return { kind, text: textFrom(text, typed.length) };
  }
  return null;
}

/** Whether a line holds words someone can write: not a picture, nor a kind this code doesn't
 *  know. */
export function holdsWords({ kind }: Pick<Line, "kind">): boolean {
  return kind in LineKind && kind !== LineKind.UNSPECIFIED && kind !== LineKind.PICTURE;
}

/** Turns a row of a document into another kind, keeping its words and its place. Only an item that
 *  holds nothing can turn into a line, so it gives null for any other, and for a habit. A row without
 *  words is made again, under the id this gives. */
export function turnRow(
  { id: parentId, rows }: DocumentRows,
  row: DocumentRow,
  kind: RowKind,
  holds: ItemHolds,
): Written | null {
  const { id } = row;
  if (row.is === "line") {
    if (!holdsWords(row.line)) return null;
    if (kind === "task") return { id, changes: turnIntoItem(row.line, true) };
    if (row.line.kind === kind) return { id, changes: [] };
    return { id, changes: [change({ case: "lineSetKind", value: { lineId: id, kind } })] };
  }
  if (row.item.habit) return null;
  if (kind === "task") return { id, changes: row.item.task ? [] : [setsTask(id, true)] };
  if (!turnsIntoText({ ...row.item, task: false }, holds)) return null;
  if (row.item.title === "") {
    const others = rows.filter((other) => other.id !== id);
    const above = rows[rows.indexOf(row) - 1]?.id ?? null;
    const madeId = newId();
    const { position, changes } = placeAfter(parentId, others, madeId, above);
    const value = { lineId: madeId, parentId, position, kind };
    return {
      id: madeId,
      changes: [...changes, deletes(id), change({ case: "lineCreate", value })],
    };
  }
  const changes = row.item.task ? [setsTask(id, false)] : [];
  changes.push(asksForText(id));
  if (kind !== LineKind.TEXT) {
    changes.push(change({ case: "lineSetKind", value: { lineId: id, kind } }));
  }
  return { id, changes };
}

/** Makes an item something that isn't a task, which turns it back into text when it holds nothing. */
export function stopTask(item: Item, holds: ItemHolds): ChangeValue[] {
  const changes = [setsTask(item.id, false)];
  const isText = item.title !== "" && turnsIntoText({ ...item, task: false }, holds);
  return isText ? [...changes, asksForText(item.id)] : changes;
}

/** Joins a line to the one above it, whose words its own go after. An item above takes no words,
 *  so only a line without any goes away under one. Gives null when it stays as it is. */
export function joinToAbove(rows: readonly DocumentRow[], id: string): Written | null {
  const index = rows.findIndex((row) => row.id === id);
  const [above, row] = [rows[index - 1], rows[index]];
  if (!above || row?.is !== "line" || !holdsWords(row.line)) return null;
  const { text } = row.line;
  if (text === "") return { id: above.id, changes: [deletes(id)] };
  if (above.is === "item" || !holdsWords(above.line)) return null;
  const joined = joinTexts(above.line.text, text);
  if (Array.from(joined).length > textLimit) return null;
  const value = { lineId: above.id, text: joined };
  return { id: above.id, changes: [change({ case: "lineSetText", value }), deletes(id)] };
}

/** Puts rows of a document inside the item above the first of them, at its end, whose rows `rowsIn`
 *  gives. Gives null when no item is above it. */
export function putInside(
  rows: readonly DocumentRow[],
  ids: readonly string[],
  rowsIn: (itemId: string) => readonly DocumentRow[],
): { parentId: string; changes: ChangeValue[] } | null {
  const above = rows[rows.findIndex((row) => ids.includes(row.id)) - 1];
  if (above?.is !== "item") return null;
  const document = { id: above.id, rows: rowsIn(above.id) };
  return { parentId: above.id, changes: moveRowsToEnd(document, ids) };
}

/** Takes rows out of the item they're inside, to the place after that item in the document it's
 *  in. */
export function takeOut(
  outer: DocumentRows,
  parentId: string,
  ids: readonly string[],
): ChangeValue[] {
  return moveRows(outer, ids, parentId);
}

/** Starts a row at the end of a document, which copies the last one that's `shown`, or gives that
 *  one when it's still without words. In an Inbox, the first row is a task, and so is one after an
 *  event. */
export function addRow({ id, rows }: DocumentRows, isInbox: boolean, shown = rows): Written {
  const last = shown.at(-1);
  if (last && !hasWords(last)) return { id: last.id, changes: [] };
  const isAfterEvent = last?.is === "item" && !last.item.task && last.item.when !== undefined;
  if (!isInbox || (last && !isAfterEvent)) return newRow(id, rows, last?.id ?? null, "");
  const itemId = newId();
  const { position, changes } = placeAfter(id, rows, itemId, last?.id ?? null);
  const value = { itemId, parentId: id, position, task: true };
  return { id: itemId, changes: [...changes, change({ case: "itemCreate", value })] };
}

/** Adds a task with a title at the end of a document, before the line without words that may be its
 *  last. */
export function addTask({ id: parentId, rows }: DocumentRows, title: string): Written {
  const id = newId();
  const last = rows.findLast(hasWords);
  const { position, changes } = placeAfter(parentId, rows, id, last?.id ?? null);
  const value = { itemId: id, parentId, position, title: limitTitle(title), task: true };
  return { id, changes: [...changes, change({ case: "itemCreate", value })] };
}

/** A row to write in a document: what it is, "page" being an item that isn't a task, and its words, as
 *  a line stores them. */
export type NewRow = { kind: RowKind | "page"; text: string };

/** Adds rows to a document, one after another in the order given: after one of its rows, at its start
 *  for null, or when that's left out, at its end, before the line without words that may be its
 *  last. What the title of an item can't hold goes inside it. */
export function addRows(
  { id: parentId, rows }: DocumentRows,
  added: readonly NewRow[],
  after: string | null = rows.findLast(hasWords)?.id ?? null,
): { ids: string[]; changes: ChangeValue[] } {
  const ids = added.map(() => newId());
  const places = moveRows({ id: parentId, rows }, ids, after);
  const positions = new Map(
    places.flatMap((each) => (each.case === "move" ? [[each.value.id, each.value.position]] : [])),
  );
  const makes = added.flatMap(({ kind, text }, index): ChangeValue[] => {
    const id = ids[index] ?? "";
    const place = { parentId, position: positions.get(id) ?? "" };
    if (kind !== "task" && kind !== "page") {
      return [change({ case: "lineCreate", value: { lineId: id, ...place, kind, text } })];
    }
    const { title, inside } = titleAndRest(text, "all");
    const value = { itemId: id, ...place, title, task: kind === "task" };
    return [change({ case: "itemCreate", value }), ...textInside(id, inside)];
  });
  const isNew = new Set(ids);
  return {
    ids,
    changes: [
      ...places.filter((each) => each.case !== "move" || !isNew.has(each.value.id)),
      ...makes,
    ],
  };
}

/** Adds a picture to a document, on a line of its own: in place of the row `at` when it's text
 *  without words, after it otherwise, and first when there's none. */
export function addPicture(
  document: DocumentRows,
  at: string | null,
  picture: PictureValue,
): Written {
  const row = document.rows.find(({ id }) => id === at);
  const isReplaced = row?.is === "line" && row.line.kind === LineKind.TEXT && row.line.text === "";
  const { id, changes } = addPictureAfter(document, { picture, caption: "" }, row?.id ?? null);
  return { id, changes: [...(isReplaced ? [deletes(row.id)] : []), ...changes] };
}

/** Adds a picture to a document with what it says under it, on a line of its own placed as
 *  `addRows` places its rows. */
export function addPictureAfter(
  { id: parentId, rows }: DocumentRows,
  { picture, caption }: { picture: PictureValue; caption: string },
  after: string | null = rows.findLast(hasWords)?.id ?? null,
): Written {
  const id = newId();
  const { position, changes } = placeAfter(parentId, rows, id, after);
  const value = { parentId, position, kind: LineKind.PICTURE, picture, text: caption };
  return {
    id,
    changes: [...changes, change({ case: "lineCreate", value: { lineId: id, ...value } })],
  };
}

/** Opens a line of text as a document to write in: its first sentence is the title, the rest goes
 *  inside, and so does a new line, whose id this gives. Someone who writes nothing there makes none
 *  of these changes, and it stays text. */
export function openLine(line: Line): Written {
  const lineId = newId();
  const value = { lineId, parentId: line.id, kind: LineKind.TEXT };
  const newLine = change({ case: "lineCreate", value });
  return { id: lineId, changes: [...turnIntoItem(line, false), newLine] };
}

/** What becomes of a row once the person writing in it leaves it. A line without words goes away,
 *  along with those they left empty above it, unless there's something below: `made` says which
 *  they made. An item that nothing makes one asks to be text again. */
export function leaveRow(
  rows: readonly DocumentRow[],
  id: string,
  made: ReadonlySet<string>,
  holds: ItemHolds,
): ChangeValue[] {
  const index = rows.findIndex((row) => row.id === id);
  const row = rows[index];
  if (row?.is === "item") {
    if (turnsIntoText(row.item, holds)) return [asksForText(id)];
    const { task, title, when, icon } = row.item;
    const isNothing = title === "" && !when && icon === "";
    const holdsNothing = turnsIntoText({ ...row.item, task: false }, holds);
    return task && isNothing && holdsNothing && made.has(id) ? [deletes(id)] : [];
  }
  const changes: ChangeValue[] = [];
  const isAtEnd = index === rows.length - 1;
  for (let at = index; at >= 0; at -= 1) {
    const left = rows[at];
    if (left?.is !== "line" || hasWords(left)) break;
    if (at !== index && !(isAtEnd && made.has(left.id))) break;
    changes.push(deletes(left.id));
  }
  return changes;
}

function hasWords(row: DocumentRow): boolean {
  if (row.is === "item") return row.item.title !== "" || !row.item.task;
  return row.line.text !== "" || !holdsWords(row.line);
}

function setsTask(itemId: string, task: boolean): ChangeValue {
  return change({ case: "itemSetTask", value: { itemId, task } });
}

function asksForText(itemId: string): ChangeValue {
  return change({ case: "itemTurnIntoText", value: { itemId } });
}

function deletes(id: string): ChangeValue {
  return change({ case: "delete", value: { id } });
}
