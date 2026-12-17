import { byPosition, itemTitleLimit, listLineProblem, newId, orderBetween } from "@foyer/shared";
import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import type { ListLine } from "@foyer/shared/gen/foyer/lists/v1/lists_pb";
import { titleOf } from "../notebook/notes";
import type { ListEdit, SyncState } from "../sync/household-sync";
import { indentLimit, lineOf, longestRising, markdownOf } from "../text/line-blocks";
import { isHeading, type Line, type LineKind, type LineRules } from "../text/lines";
import { spaceTree } from "./task-lists";

/** How many steps a task, a note or an event steps in under another in a space's list. Anything
 *  deeper shows at the last step. */
export const listDepth = 3;

/** What a line of a space's list is stored as: a line of text, or an item with the item it's
 *  listed under, or "" at the top, and how deep it's listed. */
export type StoredLine =
  | { readonly kind: "line"; readonly line: ListLine }
  | {
      readonly kind: "item";
      readonly item: Item;
      readonly parentId: string;
      readonly depth: number;
    };

/** A space's list as one document: the lines of text at its top and the items it lists, as lines
 *  in list order, with what each is stored as, and the lines of text under each item it lists, in
 *  their order, which only that item's document shows. */
export type ListDocument = {
  readonly lines: readonly Line[];
  readonly stored: ReadonlyMap<string, StoredLine>;
  readonly inside: ReadonlyMap<string, readonly ListLine[]>;
};

/** A line not stored yet, such as a task with nothing typed in it: where it stands, after the line
 *  `after` or at the start, or in place of the stored line with its id. */
export type WaitingLine = { readonly line: Line; readonly after: string | null };

/** What writing a list's lines does: the edits that store them, the lines left waiting until
 *  something is typed in them, and the items the edits delete that hold more than a title. */
export type ListWrite = {
  readonly edits: readonly ListEdit[];
  readonly waiting: readonly WaitingLine[];
  readonly losing: readonly Item[];
};

const listKinds: readonly LineKind[] = [
  "paragraph",
  "heading1",
  "heading2",
  "heading3",
  "task",
  "bulleted",
  "numbered",
];

const onlyTasks: readonly LineKind[] = ["task"];

/** Whether a line of this kind is an item: a task, a note or an event. */
export function isItemLine(kind: LineKind): boolean {
  return kind === "task" || kind === "note" || kind === "event";
}

/** The lines of a space's list: its own lines of text, and the items `spaceTree` lists, each
 *  followed by those under it, sorted together by position. Lines under an item belong to that
 *  item's document and aren't listed. */
export function listDocument(
  spaceId: string,
  items: Iterable<Item>,
  listLines: Iterable<ListLine>,
  locale?: string,
): ListDocument {
  const chunks: { id: string; position: string; entries: StoredLine[] }[] = [];
  const parents: string[] = [];
  for (const { item, depth } of spaceTree(spaceId, items)) {
    parents.length = depth;
    const entry: StoredLine = { kind: "item", item, parentId: parents[depth - 1] ?? "", depth };
    parents.push(item.id);
    if (depth === 0) chunks.push({ id: item.id, position: item.position, entries: [entry] });
    else chunks.at(-1)?.entries.push(entry);
  }
  const inside = new Map<string, ListLine[]>();
  for (const line of listLines) {
    if (line.spaceId !== spaceId) continue;
    if (line.parentId !== "") {
      inside.set(line.parentId, [...(inside.get(line.parentId) ?? []), line]);
      continue;
    }
    chunks.push({ id: line.id, position: line.position, entries: [{ kind: "line", line }] });
  }
  const entries = chunks.sort(byPosition).flatMap((chunk) => chunk.entries);
  const stored = new Map(entries.map((entry) => [idOf(entry), entry]));
  return {
    lines: entries.map((entry) => lineOfStored(entry, locale)),
    stored,
    inside: new Map(
      [...inside].flatMap(([parentId, lines]) =>
        stored.has(parentId) ? [[parentId, lines.sort(byPosition)] as const] : [],
      ),
    ),
  };
}

/** The items that hold more than a title, which turning them into a line of text would lose, each
 *  with a line saying what it holds: being a note or an event, a date, a description, ticks, a
 *  sticker, a page, or something under it. */
export function whatItemsHold(
  state: Pick<SyncState, "items" | "completions" | "stickers" | "pages" | "listLines">,
): Map<string, string> {
  const holding = new Map<string, string>();
  const holds = (itemId: string, what: string) => {
    if (itemId !== "" && !holding.has(itemId)) holding.set(itemId, what);
  };
  for (const item of state.items.values()) {
    if (item.kind === ItemKind.NOTE) holds(item.id, "It's a note");
    if (item.kind === ItemKind.EVENT) holds(item.id, "It's an event");
    if (item.date !== "") holds(item.id, "It has a date");
    if (item.description !== "") holds(item.id, "It has a description");
  }
  for (const { itemId } of state.completions.values()) holds(itemId, "It has been ticked");
  for (const { itemId } of state.stickers.values()) holds(itemId, "It's a sticker on a page");
  for (const { itemId } of state.pages.values()) holds(itemId, "It has a page");
  for (const { parentId } of state.items.values()) holds(parentId, "Something is under it");
  for (const { parentId } of state.listLines.values()) holds(parentId, "Something is under it");
  return holding;
}

/** How a space's list takes typed lines: items step in under items up to `listDepth` steps, list
 *  items under list items, the rest never, and Return after a heading or an item makes a task. A
 *  line under an item is only ever a task, as text goes in the item's document. A stored task keeps
 *  its kind while `holding` says what it holds; a note or an event always does. */
export function listRules(document: ListDocument, holding: ReadonlyMap<string, string>): LineRules {
  return {
    kinds: listKinds,
    kindsAt: (line) => (isItemLine(line.kind) && line.depth > 0 ? onlyTasks : null),
    deepest: (kind) =>
      isItemLine(kind) ? listDepth : kind === "bulleted" || kind === "numbered" ? indentLimit : 0,
    after: (kind) => (isHeading(kind) || isItemLine(kind) ? "task" : kind),
    fits: (line) =>
      isItemLine(line.kind) ? fitsTitle(line.text) : listLineProblem(markdownOf(line)) === null,
    newId,
    keeps: (line) =>
      document.stored.get(line.id)?.kind === "item" ? (holding.get(line.id) ?? null) : null,
    nests: (line, above) =>
      isItemLine(line.kind) ? isItemLine(above.kind) : isListItem(line) && isListItem(above),
  };
}

/** The lines of a list with the lines waiting among them, each in place of the stored line with its
 *  id or after the line it follows, at the end when that line is gone. */
export function withWaiting(lines: readonly Line[], waiting: readonly WaitingLine[]): Line[] {
  const shown = [...lines];
  for (const { line, after } of waiting) {
    const at = shown.findIndex(({ id }) => id === line.id);
    if (at >= 0) {
      shown[at] = line;
      continue;
    }
    const before = after === null ? -1 : shown.findIndex(({ id }) => id === after);
    shown.splice(after !== null && before < 0 ? shown.length : before + 1, 0, line);
  }
  return shown;
}

/** The edits that make a space's list, stored as `document`, into `lines` as typed: text stays at
 *  the top, each item goes under the item a step out above it, and positions stay where order
 *  allows. A blank new task waits, and a note or an event that isn't stored is left out. */
export function writeList(
  document: ListDocument,
  lines: readonly Line[],
  holding: ReadonlyMap<string, string>,
): ListWrite {
  const plans = lines.map((line, index) => planOf(line, lines[index - 1]?.id ?? null));
  function planOf(line: Line, after: string | null): Plan {
    const stored = document.stored.get(line.id);
    if (isItemLine(line.kind)) {
      if (stored?.kind === "item") return { line, stored, as: "item" };
      if (line.kind !== "task") return { line, stored, as: "skip" };
      return { line, stored, as: line.text.trim() === "" ? { after } : "item" };
    }
    const turns = stored?.kind !== "item" || !holding.has(line.id);
    return { line, stored, as: turns ? "line" : "item" };
  }

  const parentOf = new Map<string, string>();
  const chain: Line[] = [];
  const lastStep = new Set<string>();
  for (const { line, stored, as } of plans) {
    if (as !== "item") continue;
    while ((chain.at(-1)?.depth ?? -1) >= line.depth) chain.pop();
    const above = line.depth === 0 ? "" : (chain.at(-1)?.id ?? "");
    const deeper =
      stored?.kind === "item" && line.depth === listDepth && lastStep.has(stored.parentId);
    parentOf.set(line.id, deeper ? stored.parentId : above);
    if (line.depth < listDepth) lastStep.clear();
    else lastStep.add(line.id);
    chain.push(line);
  }

  const positionOf = new Map<string, string>();
  const siblings = new Map<string, Plan[]>();
  for (const plan of plans) {
    if (plan.as !== "item" && plan.as !== "line") continue;
    const parentId = parentOf.get(plan.line.id) ?? "";
    siblings.set(parentId, [...(siblings.get(parentId) ?? []), plan]);
  }
  for (const [parentId, plans] of siblings) {
    const placed = plans.filter(({ stored }) => stored && storedParent(stored) === parentId);
    const staying = new Set(longestRising(placed, ({ stored }) => storedPosition(stored)));
    const inside = (document.inside.get(parentId) ?? []).map(({ position }) => position);
    let before: string | null = null;
    plans.forEach((plan, index) => {
      let position = staying.has(plan) ? storedPosition(plan.stored) : null;
      if (position === null) {
        const next = plans.slice(index + 1).find((later) => staying.has(later));
        position = placeAmong(inside, before, next ? storedPosition(next.stored) : null);
      }
      positionOf.set(plan.line.id, position);
      before = position;
    });
  }

  const turns: ListEdit[] = [];
  const adds: ListEdit[] = [];
  const changes: ListEdit[] = [];
  const places: ListEdit[] = [];
  for (const { line, stored, as } of plans) {
    if (as !== "item" && as !== "line") continue;
    const parentId = parentOf.get(line.id) ?? "";
    const position = positionOf.get(line.id) ?? "";
    const title = line.text.trim();
    const moved =
      stored !== undefined &&
      (storedParent(stored) !== parentId || storedPosition(stored) !== position);
    if (as === "line") {
      const markdown = markdownOf(line);
      if (!stored) {
        adds.push({ kind: "addLine", lineId: line.id, parentId: "", position, markdown });
        continue;
      }
      if (stored.kind === "item") turns.push({ kind: "taskToLine", itemId: line.id, markdown });
      else if (stored.line.markdown !== markdown) {
        changes.push({ kind: "editLine", lineId: line.id, markdown });
      }
      if (moved) places.push({ kind: "moveLine", lineId: line.id, parentId: "", position });
      continue;
    }
    if (!stored) {
      adds.push({ kind: "addTask", itemId: line.id, parentId, position, title });
      continue;
    }
    if (stored.kind === "line") turns.push({ kind: "lineToTask", lineId: line.id, title });
    else if (line.kind === "task" && title !== "" && title !== stored.item.title) {
      changes.push({ kind: "retitle", itemId: line.id, title });
    }
    if (moved) places.push({ kind: "placeItem", itemId: line.id, parentId, position });
  }

  const kept = new Set(lines.map(({ id }) => id));
  const gone = [...document.stored.values()].filter((stored) => !kept.has(idOf(stored)));
  const goneItems = gone
    .flatMap((stored) => (stored.kind === "item" ? [stored] : []))
    .sort((a, b) => b.depth - a.depth);
  const deletes: ListEdit[] = [
    ...goneItems.map(({ item }): ListEdit => ({ kind: "deleteItem", itemId: item.id })),
    ...gone.flatMap((stored): ListEdit[] =>
      stored.kind === "line" ? [{ kind: "deleteLine", lineId: stored.line.id }] : [],
    ),
  ];
  return {
    edits: [...turns, ...adds, ...changes, ...places, ...deletes],
    waiting: plans.flatMap(({ line, as }) => (typeof as === "object" ? [{ line, ...as }] : [])),
    losing: goneItems.flatMap(({ item }) => (holding.has(item.id) ? [item] : [])),
  };
}

/** The done tasks of `done` a list leaves off its paper while it hides them: each done task with
 *  nothing under it but tasks it leaves off too, so a task still to do never goes with its item.
 *  Notes, events and lines of text always show. */
export function hiddenDone(document: ListDocument, done: ReadonlySet<string>): Set<string> {
  const hidden = new Set<string>();
  const holdingShown = new Set<string>();
  for (const stored of [...document.stored.values()].reverse()) {
    if (stored.kind !== "item") continue;
    const { item, parentId } = stored;
    const hides = item.kind === ItemKind.TASK && done.has(item.id) && !holdingShown.has(item.id);
    if (hides) hidden.add(item.id);
    else holdingShown.add(parentId);
  }
  return hidden;
}

/** The lines as typed, `shown`, with the lines of `document` they leave off, `hidden`, put back
 *  where they were, after the nearest line before them still there and under their own item, so
 *  writing them keeps them. A hidden line whose item has gone goes with it. */
export function withHidden(
  document: ListDocument,
  shown: readonly Line[],
  hidden: ReadonlySet<string>,
): Line[] {
  const lines = [...shown];
  if (hidden.size === 0) return lines;
  const at = (id: string) => lines.findIndex((line) => line.id === id);
  const under = (parent: number, index: number) => {
    const depth = lines[parent]?.depth ?? 0;
    return lines.slice(parent + 1, index + 1).every((line) => line.depth > depth);
  };
  document.lines.forEach((line, index) => {
    const stored = document.stored.get(line.id);
    if (!hidden.has(line.id) || stored?.kind !== "item") return;
    const parent = stored.parentId === "" ? -1 : at(stored.parentId);
    if (stored.parentId !== "" && parent < 0) return;
    let anchor = parent;
    for (let before = index - 1; before >= 0; before -= 1) {
      const found = at(document.lines[before]?.id ?? "");
      if (found < 0 || (parent >= 0 && found !== parent && !under(parent, found))) continue;
      anchor = found;
      break;
    }
    const depth = parent < 0 ? 0 : Math.min((lines[parent]?.depth ?? 0) + 1, listDepth);
    let into = anchor + 1;
    while ((lines[into]?.depth ?? -1) > depth) into += 1;
    lines.splice(into, 0, { ...line, depth });
  });
  return lines;
}

/** The headings of `lines` whose sections hold tasks, every one of them `hidden`: a heading's
 *  section runs to the next heading of its size or bigger. */
export function allDoneHeadings(lines: readonly Line[], hidden: ReadonlySet<string>): Set<string> {
  const allDone = new Set<string>();
  lines.forEach((heading, index) => {
    if (!isHeading(heading.kind)) return;
    let tasks = 0;
    for (const line of lines.slice(index + 1)) {
      if (isHeading(line.kind) && sizeOf(line.kind) >= sizeOf(heading.kind)) break;
      if (line.kind !== "task") continue;
      if (!hidden.has(line.id)) return;
      tasks += 1;
    }
    if (tasks > 0) allDone.add(heading.id);
  });
  return allDone;
}

/** How many tasks are right under each item a space's list holds, and how many of them `done` says
 *  are done, for each item with any. Lines and other items under it aren't counted. */
export function subtaskCounts(
  document: ListDocument,
  done: (itemId: string) => boolean,
): Map<string, { done: number; all: number }> {
  const counts = new Map<string, { done: number; all: number }>();
  for (const stored of document.stored.values()) {
    if (stored.kind !== "item" || stored.parentId === "") continue;
    if (stored.item.kind !== ItemKind.TASK) continue;
    const count = counts.get(stored.parentId) ?? { done: 0, all: 0 };
    counts.set(stored.parentId, {
      done: count.done + (done(stored.item.id) ? 1 : 0),
      all: count.all + 1,
    });
  }
  return counts;
}

/** The item the line `lineId` is listed under among `lines`, and the item listed right above it
 *  under the same one, if any, or null for a line at the top of the list. */
export function listedUnder(
  lines: readonly Line[],
  lineId: string,
): { parentId: string; after: string | null } | null {
  const at = lines.findIndex(({ id }) => id === lineId);
  const line = lines[at];
  if (!line || line.depth === 0) return null;
  let after: string | null = null;
  for (let index = at - 1; index >= 0; index -= 1) {
    const above = lines[index];
    if (!above) continue;
    if (above.depth < line.depth) return { parentId: above.id, after };
    if (above.depth === line.depth) after ??= above.id;
  }
  return null;
}

/** Where the list offers a new task at the foot of a heading's section: after the last line of
 *  each section a heading of its size or bigger ends, and after the list's last line. A heading
 *  with nothing under it has no section, and so no foot. */
export function newTaskSpots(lines: readonly Line[]): string[] {
  const spots: string[] = [];
  let heading: LineKind | null = null;
  lines.forEach((line, index) => {
    const before = lines[index - 1];
    if (!isHeading(line.kind)) return;
    if (
      heading !== null &&
      before &&
      !isHeading(before.kind) &&
      sizeOf(line.kind) >= sizeOf(heading)
    ) {
      spots.push(before.id);
    }
    heading = line.kind;
  });
  const last = lines.at(-1);
  if (last && !isHeading(last.kind)) spots.push(last.id);
  return spots;
}

type Plan = {
  line: Line;
  stored: StoredLine | undefined;
  as: "line" | "item" | "skip" | { after: string | null };
};

/** A position for an item placed among the items under a parent after the one at `before`, or
 *  first when null, and before the one at `next`, or last when null, that keeps it next to them in
 *  the parent's document, whose lines of text, at the positions `inside`, the list doesn't show:
 *  right after the item before it, ahead of any line that follows that item, or right before the
 *  item after it when it's first, or at the document's end when it's alone. */
function placeAmong(inside: readonly string[], before: string | null, next: string | null): string {
  if (before !== null) {
    const line = inside.find((position) => position > before);
    return orderBetween(before, line !== undefined && (next === null || line < next) ? line : next);
  }
  const above = inside.filter((position) => next === null || position < next).at(-1);
  return orderBetween(above ?? null, next);
}

function lineOfStored(stored: StoredLine, locale?: string): Line {
  if (stored.kind === "line") return lineOf({ id: stored.line.id, markdown: stored.line.markdown });
  const { item, depth } = stored;
  const kind =
    item.kind === ItemKind.NOTE ? "note" : item.kind === ItemKind.EVENT ? "event" : "task";
  return { id: item.id, kind, depth: Math.min(depth, listDepth), text: titleOf(item, locale) };
}

function idOf(stored: StoredLine): string {
  return stored.kind === "line" ? stored.line.id : stored.item.id;
}

function storedParent(stored: StoredLine): string {
  return stored.kind === "line" ? "" : stored.parentId;
}

function storedPosition(stored: StoredLine | undefined): string {
  if (!stored) return "";
  return stored.kind === "line" ? stored.line.position : stored.item.position;
}

function sizeOf(heading: LineKind): number {
  return heading === "heading1" ? 3 : heading === "heading2" ? 2 : 1;
}

function isListItem(line: Line): boolean {
  return line.kind === "bulleted" || line.kind === "numbered";
}

function fitsTitle(text: string): boolean {
  return !/[\n\r]/.test(text) && Array.from(text.trim()).length <= itemTitleLimit;
}
