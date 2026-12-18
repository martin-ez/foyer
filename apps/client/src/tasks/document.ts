import {
  byPosition,
  itemDescriptionProblem,
  itemTitleProblem,
  listLineProblem,
  newId,
  orderBetween,
  writeBlockMarkdown,
} from "@foyer/shared";
import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import type { ListLine } from "@foyer/shared/gen/foyer/lists/v1/lists_pb";
import { titleOf } from "../notebook/notes";
import type { Opened } from "../shell/layers";
import { indentLimit, lineOf, markdownOf } from "../text/line-blocks";
import { isHeading, type Line, type LineKind, type LineRules } from "../text/lines";

/** What lies in an item's document after an event's description, in its order: lines of text and
 *  the items under it. */
export type DocumentEntry =
  | { readonly kind: "line"; readonly line: ListLine }
  | { readonly kind: "item"; readonly item: Item };

/** A line the document doesn't hold yet, which waits to be typed in: a task line, as it has no
 *  title, or a line of text the document opened waiting in, shown after the line `after`, or first
 *  when null. */
export type WaitingTask = { readonly line: Line; readonly after: string | null };

/** A change that makes an item's document hold what was typed. */
export type DocumentChange =
  | { readonly kind: "describe"; readonly description: string }
  | { readonly kind: "addLine"; readonly lineId: string; position: string; markdown: string }
  | { readonly kind: "editLine"; readonly lineId: string; readonly markdown: string }
  | { readonly kind: "moveLine"; readonly lineId: string; readonly position: string }
  | { readonly kind: "deleteLine"; readonly lineId: string }
  | { readonly kind: "addTask"; readonly itemId: string; position: string; title: string }
  | { readonly kind: "retitle"; readonly itemId: string; readonly title: string }
  | { readonly kind: "moveItem"; readonly itemId: string; readonly position: string }
  | { readonly kind: "deleteTask"; readonly itemId: string }
  | { readonly kind: "lineToTask"; readonly lineId: string; readonly title: string }
  | { readonly kind: "taskToLine"; readonly itemId: string; readonly markdown: string };

const kinds: readonly LineKind[] = [
  "paragraph",
  "heading1",
  "heading2",
  "heading3",
  "task",
  "bulleted",
  "numbered",
];

/** The id of the line an event's description is typed in, first in its document. */
export function descriptionLineId(itemId: string): string {
  return `description:${itemId}`;
}

/** The lines that start an item's document from words typed with it, such as capture's details:
 *  one paragraph for each line that isn't blank, trimmed, in order, each with a new id. */
export function wordsAsLines(
  words: string,
): { readonly lineId: string; readonly position: string; readonly markdown: string }[] {
  let position: string | null = null;
  return words
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .map((text) => {
      position = orderBetween(position, null);
      const runs = [{ text, bold: false, italic: false }];
      const markdown = writeBlockMarkdown({ kind: "paragraph", indent: 0, runs });
      return { lineId: newId(), position, markdown };
    });
}

/** The lines and items under the item `parentId`, in their order. */
export function documentEntries(
  parentId: string,
  lines: Iterable<ListLine>,
  items: Iterable<Item>,
): DocumentEntry[] {
  const entries: { entry: DocumentEntry; id: string; position: string }[] = [];
  for (const line of lines) {
    if (line.parentId === parentId)
      entries.push({ entry: { kind: "line", line }, id: line.id, position: line.position });
  }
  for (const item of items) {
    if (item.parentId === parentId)
      entries.push({ entry: { kind: "item", item }, id: item.id, position: item.position });
  }
  return entries.sort(byPosition).map(({ entry }) => entry);
}

/** The ids of the items whose documents hold anything: a line, or an item, under them. */
export function holdingAnything(lines: Iterable<ListLine>, items: Iterable<Item>): Set<string> {
  const parents = new Set<string>();
  for (const { parentId } of lines) if (parentId !== "") parents.add(parentId);
  for (const { parentId } of items) if (parentId !== "") parents.add(parentId);
  return parents;
}

/** An item's document as lines: an event's description first, then each line under it, and each
 *  item under it by its title, as a task, a note or an event. `waiting` are task lines not named
 *  yet. */
export function documentLines(
  parent: Item,
  entries: readonly DocumentEntry[],
  waiting: readonly WaitingTask[] = [],
): Line[] {
  const description: Line[] =
    parent.kind === ItemKind.EVENT
      ? [
          {
            id: descriptionLineId(parent.id),
            kind: "paragraph",
            depth: 0,
            text: parent.description,
          },
        ]
      : [];
  const stored = [...description, ...entries.map(lineOfEntry)];
  const named = stored.map((line) => {
    const turned = waiting.find((each) => each.line.id === line.id);
    return turned ? turned.line : line;
  });
  const shown = new Set(named.map(({ id }) => id));
  const lines = [...named];
  for (const { line, after } of waiting) {
    if (shown.has(line.id)) continue;
    const index = after === null ? -1 : lines.findIndex(({ id }) => id === after);
    lines.splice(index + 1, 0, line);
    shown.add(line.id);
  }
  return lines;
}

/** What an item's document allows its lines: text, headings, tasks and lists stepping in, Return
 *  after a heading or a task making a task. An event's or a note's line keeps its title from
 *  `titles`, and titles and an event's description keep to their limits. */
export function documentRules(parent: Item, titles: ReadonlyMap<string, string>): LineRules {
  const description = descriptionLineId(parent.id);
  return {
    kinds,
    deepest: (kind) => (kind === "bulleted" || kind === "numbered" ? indentLimit : 0),
    after: (kind) => (kind === "task" || isHeading(kind) ? "task" : kind),
    fits: (line) => {
      if (line.id === description) return itemDescriptionProblem(line.text) === null;
      const title = titles.get(line.id);
      if (title !== undefined) return line.text === title;
      if (line.kind === "task") return line.text.trim() === "" || typedTitleOf(line) !== null;
      return listLineProblem(markdownOf(line)) === null;
    },
    newId,
  };
}

/** What the document needs to know of the items under it: whether a task has anything to lose,
 *  such as a tick, a date or what's under it, which keeps typing from deleting it or turning it into
 *  text. */
export type DocumentItems = { keeps(itemId: string): boolean };

/** The changes that make the document `entries` hold into the `written` lines, moving as few as
 *  it can, and the task lines it can't hold yet, as they have no title. Events and notes, and tasks
 *  with anything to lose, stay as they are. */
export function documentChanges(
  parent: Item,
  entries: readonly DocumentEntry[],
  written: readonly Line[],
  items: DocumentItems,
): { changes: DocumentChange[]; waiting: WaitingTask[] } {
  const stored = new Map(entries.map((entry) => [idOf(entry), entry]));
  const description = descriptionLineId(parent.id);
  const changes: DocumentChange[] = [];
  const waiting: WaitingTask[] = [];
  const placed: Placed[] = [];
  let after: string | null = parent.kind === ItemKind.EVENT ? description : null;

  for (const line of written) {
    if (line.id === description) {
      if (line.text !== parent.description) {
        changes.push({ kind: "describe", description: line.text });
      }
      continue;
    }
    const entry = stored.get(line.id);
    const title = line.kind === "task" ? typedTitleOf(line) : null;
    if (line.kind === "task" && title === null && entry?.kind !== "item") {
      waiting.push({ line, after });
      if (entry?.kind === "line" && entry.line.markdown !== "") {
        changes.push({ kind: "editLine", lineId: line.id, markdown: "" });
      }
      if (entry) placed.push({ id: line.id, entry, turned: null });
      after = line.id;
      continue;
    }
    placed.push({ id: line.id, entry, turned: entry ? null : line });
    after = line.id;
    if (!entry) continue;
    if (entry.kind === "line") {
      if (title !== null) changes.push({ kind: "lineToTask", lineId: line.id, title });
      else if (markdownOf(line) !== entry.line.markdown) {
        changes.push({ kind: "editLine", lineId: line.id, markdown: markdownOf(line) });
      }
      continue;
    }
    const { item } = entry;
    if (item.kind !== ItemKind.TASK) continue;
    if (line.kind !== "task") {
      if (!items.keeps(item.id)) {
        changes.push({ kind: "taskToLine", itemId: item.id, markdown: markdownOf(line) });
      }
      continue;
    }
    if (title !== null && title !== item.title) {
      changes.push({ kind: "retitle", itemId: item.id, title });
    }
  }

  const kept = new Set(placed.map(({ id }) => id));
  const deleted = new Set<string>();
  for (const entry of entries) {
    const id = idOf(entry);
    if (kept.has(id)) continue;
    if (entry.kind === "line") {
      changes.push({ kind: "deleteLine", lineId: id });
      deleted.add(id);
    } else if (entry.item.kind === ItemKind.TASK && !items.keeps(id)) {
      changes.push({ kind: "deleteTask", itemId: id });
      deleted.add(id);
    }
  }
  const order = withStaying(placed, entries, deleted);
  changes.push(...placings(order, changes));
  return { changes, waiting };
}

type Placed = { id: string; entry: DocumentEntry | undefined; turned: Line | null };

function withStaying(
  placed: readonly Placed[],
  entries: readonly DocumentEntry[],
  deleted: ReadonlySet<string>,
): Placed[] {
  const order = [...placed];
  const at = new Set(order.map(({ id }) => id));
  entries.forEach((entry, index) => {
    const id = idOf(entry);
    if (at.has(id) || deleted.has(id)) return;
    const before = entries
      .slice(0, index)
      .reverse()
      .find((each) => at.has(idOf(each)));
    const where = before ? order.findIndex((each) => each.id === idOf(before)) + 1 : 0;
    order.splice(where, 0, { id, entry, turned: null });
    at.add(id);
  });
  return order;
}

function placings(order: readonly Placed[], changes: readonly DocumentChange[]): DocumentChange[] {
  const storedOrder = order.flatMap(({ id, entry }) =>
    entry && positionOf(entry) !== "" ? [{ id, position: positionOf(entry) }] : [],
  );
  const staying = new Set(longestRising(storedOrder).map(({ id }) => id));
  const positions = order.map(({ id, entry }) =>
    entry && staying.has(id) ? positionOf(entry) : null,
  );
  const turnedToTask = new Set(
    changes.flatMap((change) => (change.kind === "lineToTask" ? [change.lineId] : [])),
  );
  const turnedToLine = new Set(
    changes.flatMap((change) => (change.kind === "taskToLine" ? [change.itemId] : [])),
  );
  const placing: DocumentChange[] = [];
  let before: string | null = null;
  order.forEach(({ id, entry, turned }, index) => {
    let position = positions[index] ?? null;
    if (position === null) {
      const next = positions.slice(index + 1).find((each) => each !== null) ?? null;
      position = orderBetween(before, next);
      positions[index] = position;
      if (turned) {
        const title = turned.kind === "task" ? typedTitleOf(turned) : null;
        placing.push(
          title !== null
            ? { kind: "addTask", itemId: id, position, title }
            : { kind: "addLine", lineId: id, position, markdown: markdownOf(turned) },
        );
      } else if (entry) {
        const isLine =
          (entry.kind === "line" && !turnedToTask.has(id)) ||
          (entry.kind === "item" && turnedToLine.has(id));
        placing.push(
          isLine
            ? { kind: "moveLine", lineId: id, position }
            : { kind: "moveItem", itemId: id, position },
        );
      }
    }
    before = position;
  });
  return placing;
}

function lineOfEntry(entry: DocumentEntry): Line {
  if (entry.kind === "line") return lineOf(entry.line);
  const { item } = entry;
  const kind: LineKind =
    item.kind === ItemKind.TASK ? "task" : item.kind === ItemKind.NOTE ? "note" : "event";
  return { id: item.id, kind, depth: 0, text: titleOf(item) };
}

function idOf(entry: DocumentEntry): string {
  return entry.kind === "line" ? entry.line.id : entry.item.id;
}

function positionOf(entry: DocumentEntry): string {
  return entry.kind === "line" ? entry.line.position : entry.item.position;
}

function typedTitleOf(line: Line): string | null {
  const title = line.text.trim();
  return itemTitleProblem(title) === null ? title : null;
}

function longestRising<T extends { position: string }>(entries: readonly T[]): T[] {
  const ends: number[] = [];
  const previous: number[] = [];
  entries.forEach((entry, index) => {
    let low = 0;
    let high = ends.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      const end = entries[ends[middle] ?? 0];
      if (end && end.position < entry.position) low = middle + 1;
      else high = middle;
    }
    previous[index] = low > 0 ? (ends[low - 1] ?? -1) : -1;
    ends[low] = index;
  });
  const rising: T[] = [];
  for (let at = ends[ends.length - 1] ?? -1; at >= 0; at = previous[at] ?? -1) {
    const entry = entries[at];
    if (entry) rising.unshift(entry);
  }
  return rising;
}

/** Whether a layer holds a task's or an event's document, rather than a notebook or a note's page,
 *  as a task turned into a note shows its notebook. */
export function holdsDocument(
  opened: Opened,
  state: { items: ReadonlyMap<string, Item> },
): boolean {
  return opened.kind === "item" && state.items.get(opened.itemId)?.kind !== ItemKind.NOTE;
}
