import { create, type MessageInitShape } from "@bufbuild/protobuf";
import { type Change, ChangeSchema } from "./gen/foyer/documents/v1/change_pb";
import type { Item, Tick } from "./gen/foyer/documents/v1/item_pb";
import { type Line, LineKind } from "./gen/foyer/documents/v1/line_pb";
import { newId } from "./id";
import { limitTitle } from "./item";
import { byPosition, positionsInOrder } from "./order";
import { itemsLinkedIn, plainText, readText, splitRuns, type TextRun, writeText } from "./text";

/** What a person or an agent does, as a change still without its id and time. */
export type ChangeValue = Change["change"];

/** A row of a document: an item in it, or a line. */
export type DocumentRow =
  | { is: "item"; id: string; position: string; item: Item }
  | { is: "line"; id: string; position: string; line: Line };

/** The rows of an item's document, in order. Things that belong to it without being rows, such as
 *  an event made on the calendar, are left out. */
export function documentRows(
  parentId: string,
  items: Iterable<Item>,
  lines: Iterable<Line>,
): DocumentRow[] {
  const rows: DocumentRow[] = [];
  for (const item of items) {
    if (item.parentId !== parentId || item.position === "") continue;
    rows.push({ is: "item", id: item.id, position: item.position, item });
  }
  for (const line of lines) {
    if (line.parentId !== parentId) continue;
    rows.push({ is: "line", id: line.id, position: line.position, line });
  }
  return rows.sort(byPosition);
}

/** Starts a new row after another, or at the start for null. It copies the row before: a task after
 *  a task, a bullet after a bullet, a number after a number, and text after anything else. */
export function newRow(
  parentId: string,
  rows: readonly DocumentRow[],
  after: string | null,
  text: string,
): { id: string; changes: ChangeValue[] } {
  const id = newId();
  const before = rows.find((row) => row.id === after);
  const { position, changes } = placeAfter(parentId, rows, id, before?.id ?? null);
  if (before?.is === "item" && before.item.task) {
    const { title, inside } = titleAndRest(text, "all");
    const value = { itemId: id, parentId, position, title, task: true };
    changes.push(change({ case: "itemCreate", value }), ...textInside(id, inside));
  } else {
    const value = { lineId: id, parentId, position, kind: kindAfter(before), text };
    changes.push(change({ case: "lineCreate", value }));
  }
  return { id, changes };
}

/** Turns a line into an item. A task keeps all its words as its title if it can. Anything else
 *  keeps its first sentence. What a title can't hold, such as a link, goes inside as text. */
export function turnIntoItem(line: Line, task: boolean): ChangeValue[] {
  const { title, inside } = titleAndRest(line.text, task ? "all" : "sentence");
  const value = { lineId: line.id, title, task };
  return [change({ case: "lineTurnIntoItem", value }), ...textInside(line.id, inside)];
}

/** What a line's words become when it turns into an item: its title, which is its first sentence or
 *  all of it, and the text that goes inside, empty when the title holds everything. A title holds
 *  no links, so words with one in the title's part go inside whole. */
export function titleAndRest(
  text: string,
  keep: "all" | "sentence",
): { title: string; inside: string } {
  const words = plainText(text);
  const sentence = keep === "sentence" ? firstSentence(words) : words.length;
  const fitting = limitTitle(words.slice(0, sentence)).length;
  const end = fitting < sentence ? wordBreak(words, fitting) : fitting;
  const [first, rest] = splitRuns(readText(text), end);
  const losesMark = first.some(({ marks }) => marks.length > 0);
  return {
    title: words.slice(0, end).trim(),
    inside: losesMark ? text : writeText(trimStart(rest)),
  };
}

/** What decides whether an item has to stay one, beside its own values: whether it holds any item
 *  or line, was ever ticked, or has a link to it from anywhere. */
export type ItemHolds = { rows: boolean; ticks: boolean; links: boolean };

/** What an item holds that keeps it one, as far as these items, lines and ticks tell, leaving out the
 *  lines and items `without`. */
export function holdsOf(
  {
    item,
    line,
    tick,
  }: {
    item: ReadonlyMap<string, Item>;
    line: ReadonlyMap<string, Line>;
    tick: ReadonlyMap<string, Tick>;
  },
  itemId: string,
  without: ReadonlySet<string> = new Set(),
): ItemHolds {
  const some = <Row extends { id: string }>(
    all: ReadonlyMap<string, Row>,
    is: (row: Row) => boolean,
  ) => {
    for (const row of all.values()) if (is(row) && !without.has(row.id)) return true;
    return false;
  };
  return {
    rows:
      some(item, ({ parentId }) => parentId === itemId) ||
      some(line, ({ parentId }) => parentId === itemId),
    ticks: some(tick, (each) => each.itemId === itemId),
    links: some(line, ({ text }) => text.includes(itemId) && itemsLinkedIn(text).includes(itemId)),
  };
}

/** Whether an item turns back into a line of text once a person leaves it: it isn't a task, a space
 *  or a budget item, has no date, icon or description from Google, and holds nothing. A habit never
 *  turns into text, and only goes, without a title. A device can't see every link to it, so only the
 *  household knows for sure. */
export function turnsIntoText(
  item: Pick<
    Item,
    "title" | "task" | "when" | "icon" | "googleDescription" | "space" | "budget" | "habit"
  >,
  holds: ItemHolds,
): boolean {
  if (item.task || item.when || item.icon !== "" || item.googleDescription !== "") return false;
  if (item.space || item.budget || (item.habit && item.title !== "")) return false;
  return !(holds.rows || holds.ticks || holds.links);
}

/** The change that puts text inside an item as its first line, or none for no text. */
export function textInside(parentId: string, text: string): ChangeValue[] {
  if (text === "") return [];
  const value = { lineId: newId(), parentId, kind: LineKind.TEXT, text };
  return [change({ case: "lineCreate", value })];
}

/** The position a row takes after another of a document, or at its start for null, with the changes
 *  that move rows sharing a position to make room. */
export function placeAfter(
  parentId: string,
  others: readonly DocumentRow[],
  id: string,
  after: string | null,
): { position: string; changes: ChangeValue[] } {
  const index = others.findIndex((row) => row.id === after) + 1;
  const ordered = [...others.slice(0, index), { id, position: "" }, ...others.slice(index)];
  const positions = positionsInOrder(ordered, id);
  const changes = [...positions]
    .filter(([moved]) => moved !== id)
    .map(([moved, position]) => change({ case: "move", value: { id: moved, parentId, position } }));
  return { position: positions.get(id) ?? "", changes };
}

function kindAfter(before: DocumentRow | undefined): LineKind {
  if (before?.is !== "line") return LineKind.TEXT;
  const { kind } = before.line;
  return kind === LineKind.BULLET || kind === LineKind.NUMBER ? kind : LineKind.TEXT;
}

type ChangeInit = NonNullable<MessageInitShape<typeof ChangeSchema>["change"]>;

/** A change with its values, the rest left out. */
export function change(value: ChangeInit): ChangeValue {
  return create(ChangeSchema, { change: value }).change;
}

function firstSentence(words: string): number {
  const start = words.length - words.trimStart().length;
  for (const end of words.slice(start).matchAll(/[.!?…]+["'”’)\]]*\s+/g)) {
    const next = start + end.index + end[0].length;
    if (next < words.length && !isLowercase(words.charAt(next))) return next;
  }
  return words.length;
}

function isLowercase(letter: string): boolean {
  return letter !== letter.toUpperCase();
}

function wordBreak(words: string, limit: number): number {
  const space = words.lastIndexOf(" ", limit);
  return space > 0 ? space : limit;
}

function trimStart(runs: readonly TextRun[]): TextRun[] {
  const [first, ...rest] = runs;
  if (!first || first.marks.length > 0) return [...runs];
  return [{ ...first, text: first.text.trimStart() }, ...rest];
}
