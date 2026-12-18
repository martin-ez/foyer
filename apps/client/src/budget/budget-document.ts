import {
  type BudgetKindName,
  budgetKindName,
  budgetKindNamed,
  budgetKinds,
  budgetSums,
  byPosition,
  type CountedBudgetItem,
  itemTitleLimit,
  listLineProblem,
  monthlyAmount,
  newId,
  orderBetween,
  paidOffBefore,
} from "@foyer/shared";
import type { DebtStatement } from "@foyer/shared/gen/foyer/debt/v1/debt_pb";
import type { Item } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import type { ListLine } from "@foyer/shared/gen/foyer/lists/v1/lists_pb";
import type { ListEdit } from "../sync/household-sync";
import type { WaitingLine } from "../tasks/list-document";
import { indentLimit, lineOf, longestRising, markdownOf } from "../text/line-blocks";
import { isHeading, type Line, type LineKind, type LineRules } from "../text/lines";
import { statementsOf } from "./budget-item";

/** What each kind of budget item is called, as its heading prints it. */
export const kindNames: Readonly<Record<BudgetKindName, string>> = {
  income: "Income",
  expense: "Expenses",
  debt: "Debt",
  subscription: "Subscriptions",
  budget: "Budgets",
};

/** What a line of the Budget space's list is stored as: one of the household's own headings, or a
 *  budget item. */
export type StoredBudgetLine =
  | { readonly kind: "line"; readonly line: ListLine }
  | { readonly kind: "item"; readonly item: Item };

/** One kind's section of the Budget space's list: its own headings and its items, as lines in list
 *  order, what each is stored as, what each item counts for in the month, nothing for the Debts
 *  `paidOff` holds, and their sum, leaving out the items `takenOut` holds. */
export type BudgetSection = {
  readonly kind: BudgetKindName;
  readonly lines: readonly Line[];
  readonly stored: ReadonlyMap<string, StoredBudgetLine>;
  readonly monthly: ReadonlyMap<string, number>;
  readonly sum: number;
  readonly takenOut: ReadonlySet<string>;
  readonly paidOff: ReadonlySet<string>;
};

/** The Budget space's list as one document: a section for each kind, in the kinds' order, whether
 *  it holds anything or not, and what all the money going out comes to in a month. */
export type BudgetDocument = { readonly sections: readonly BudgetSection[]; readonly out: number };

/** How a Budget document counts its month: the day its sums are for, today or a plan's own day,
 *  with the Debts' statements then, which say which Debts were paid off before its month, and the
 *  items a draft takes out. Without a day, no Debt is paid off. */
export type BudgetCounting = {
  readonly on?: string;
  readonly statements?: Iterable<DebtStatement>;
  readonly takenOut?: ReadonlySet<string>;
};

/** The Budget space's list, from its budget items and lines, counted as `counting` says: what it
 *  leaves out of the sums stays in its place. Lines under an item are its document's, and an item
 *  or a line of a kind the device doesn't know shows nowhere. */
export function budgetDocument(
  items: Iterable<Item>,
  listLines: Iterable<ListLine>,
  counting: BudgetCounting = {},
): BudgetDocument {
  const { on, takenOut = nothingTakenOut } = counting;
  const statements = [...(counting.statements ?? [])];
  const entries = new Map<BudgetKindName, { id: string; position: string; at: StoredBudgetLine }[]>(
    budgetKinds.map((kind) => [kind, []]),
  );
  const paidOff = new Set<string>();
  const counted: CountedBudgetItem[] = [];
  for (const item of items) {
    const kind = budgetKindName(item.budgetKind);
    if (!kind) continue;
    entries.get(kind)?.push({ id: item.id, position: item.position, at: { kind: "item", item } });
    const isPaidOff =
      kind === "debt" &&
      on !== undefined &&
      paidOffBefore(item, statementsOf(item.id, statements), on);
    if (isPaidOff) paidOff.add(item.id);
    if (!takenOut.has(item.id)) {
      counted.push({
        budgetKind: kind,
        amount: item.amount,
        repeat: item.repeat,
        paidOff: isPaidOff,
      });
    }
  }
  for (const line of listLines) {
    const kind = budgetKindName(line.budgetKind);
    if (!kind || line.parentId !== "") continue;
    entries.get(kind)?.push({ id: line.id, position: line.position, at: { kind: "line", line } });
  }
  const sums = budgetSums(counted);
  const sections = budgetKinds.map((kind): BudgetSection => {
    const inOrder = (entries.get(kind) ?? []).sort(byPosition);
    const monthly = new Map<string, number>();
    for (const { at } of inOrder) {
      if (at.kind !== "item") continue;
      const amount = monthlyAmount(at.item.amount, at.item.repeat);
      if (amount !== null) monthly.set(at.item.id, paidOff.has(at.item.id) ? 0 : amount);
    }
    const among = (ids: ReadonlySet<string>) =>
      new Set(inOrder.flatMap(({ id }) => (ids.has(id) ? [id] : [])));
    return {
      kind,
      lines: inOrder.map(({ at }) => lineOfStored(at)),
      stored: new Map(inOrder.map(({ id, at }) => [id, at])),
      monthly,
      sum: sums[kind],
      takenOut: among(takenOut),
      paidOff: among(paidOff),
    };
  });
  return { sections, out: sums.out };
}

const nothingTakenOut: ReadonlySet<string> = new Set();

const headingKinds: readonly LineKind[] = ["heading2", "heading3"];
const noKinds: readonly LineKind[] = [];

/** How a section of the Budget space's list takes typed lines: headings 2 and 3, which turn into
 *  each other, and items' names, which never turn into a heading. Nothing steps in, and Return
 *  makes a heading, since items are added only with the capture. */
export const budgetRules: LineRules = {
  kinds: headingKinds,
  kindsAt: (line) => (line.kind === "budget" ? noKinds : null),
  deepest: () => 0,
  after: () => "heading2",
  fits: (line) =>
    line.kind === "budget" ? fitsTitle(line.text) : listLineProblem(markdownOf(line)) === null,
  newId,
  nests: () => false,
};

/** Where an item lands right after the line `lineId` of `section`, among the lines stored there:
 *  between it and the next, or after it at the end. Null when the line isn't stored in the section,
 *  as once it's gone, for the item to land at the end of its kind. */
export function positionAfter(section: BudgetSection, lineId: string): string | null {
  if (!section.stored.has(lineId)) return null;
  const at = section.lines.findIndex(({ id }) => id === lineId);
  const next = section.lines.slice(at + 1).find(({ id }) => section.stored.has(id));
  return orderBetween(
    storedPosition(section, lineId),
    next ? storedPosition(section, next.id) : null,
  );
}

/** What writing a section's lines does: the edits that store them, the new headings left waiting
 *  until something is typed in them, and the items the edits delete. */
export type BudgetWrite = {
  readonly edits: readonly ListEdit[];
  readonly waiting: readonly WaitingLine[];
  readonly losing: readonly Item[];
};

/** The edits that make `section` as stored into `lines` as typed: names and headings as typed, new
 *  headings in its kind, positions kept where the order allows, and what's gone deleted. A new
 *  heading with nothing typed in it waits. */
export function writeBudgetSection(section: BudgetSection, lines: readonly Line[]): BudgetWrite {
  const waits = (line: Line) => !section.stored.has(line.id) && line.text.trim() === "";
  const kept = lines.filter((line) => !waits(line));
  const waiting = lines.flatMap((line, index): WaitingLine[] =>
    waits(line) ? [{ line, after: lines[index - 1]?.id ?? null }] : [],
  );
  const placed = kept.filter(({ id }) => section.stored.has(id));
  const staying = new Set(longestRising(placed, ({ id }) => storedPosition(section, id)));
  const positions = new Map<string, string>();
  let before: string | null = null;
  kept.forEach((line, index) => {
    let position = staying.has(line) ? storedPosition(section, line.id) : null;
    if (position === null) {
      const next = kept.slice(index + 1).find((later) => staying.has(later));
      position = orderBetween(before, next ? storedPosition(section, next.id) : null);
    }
    positions.set(line.id, position);
    before = position;
  });

  const adds: ListEdit[] = [];
  const changes: ListEdit[] = [];
  const places: ListEdit[] = [];
  for (const line of kept) {
    const position = positions.get(line.id) ?? "";
    const stored = section.stored.get(line.id);
    if (!stored) {
      if (line.kind === "budget") continue;
      const budgetKind = budgetKindNamed(section.kind);
      const markdown = markdownOf(line);
      adds.push({ kind: "addLine", lineId: line.id, parentId: "", position, markdown, budgetKind });
      continue;
    }
    const moved = storedPosition(section, line.id) !== position;
    if (stored.kind === "item") {
      const title = line.text.trim();
      if (title !== "" && title !== stored.item.title) {
        changes.push({ kind: "retitle", itemId: line.id, title });
      }
      if (moved) places.push({ kind: "placeItem", itemId: line.id, parentId: "", position });
      continue;
    }
    const markdown = markdownOf(line);
    if (markdown !== stored.line.markdown) {
      changes.push({ kind: "editLine", lineId: line.id, markdown });
    }
    if (moved) places.push({ kind: "moveLine", lineId: line.id, parentId: "", position });
  }

  const shown = new Set(lines.map(({ id }) => id));
  const gone = [...section.stored].filter(([id]) => !shown.has(id)).map(([, stored]) => stored);
  const losing = gone.flatMap((stored) => (stored.kind === "item" ? [stored.item] : []));
  const deletes = gone.map(
    (stored): ListEdit =>
      stored.kind === "item"
        ? { kind: "deleteItem", itemId: stored.item.id }
        : { kind: "deleteLine", lineId: stored.line.id },
  );
  return { edits: [...adds, ...changes, ...places, ...deletes], waiting, losing };
}

/** The lines of a budget item's document, its description, in their order. */
export function itemLines(itemId: string, listLines: Iterable<ListLine>): Line[] {
  return [...listLines]
    .filter(({ parentId }) => parentId === itemId)
    .sort(byPosition)
    .map((line) => lineOf({ id: line.id, markdown: line.markdown }));
}

const textKinds: readonly LineKind[] = [
  "paragraph",
  "heading1",
  "heading2",
  "heading3",
  "bulleted",
  "numbered",
];

/** How a budget item's description takes typed lines: text, headings and lists stepping in, as a
 *  task's document does, but never a task, since nothing but lines goes under a budget item. */
export const itemLineRules: LineRules = {
  kinds: textKinds,
  deepest: (kind) => (kind === "bulleted" || kind === "numbered" ? indentLimit : 0),
  after: (kind) => (isHeading(kind) ? "paragraph" : kind),
  fits: (line) => line.kind !== "task" && listLineProblem(markdownOf(line)) === null,
  newId,
};

/** The edits that make the lines under the budget item `itemId`, stored as `stored`, into `lines`
 *  as typed: changed ones edited, positions kept where the order allows, and what's gone deleted.
 *  A new line with nothing typed in it waits. */
export function writeItemLines(
  itemId: string,
  stored: Iterable<ListLine>,
  lines: readonly Line[],
): { edits: ListEdit[]; waiting: WaitingLine[] } {
  const known = new Map(
    [...stored].filter(({ parentId }) => parentId === itemId).map((line) => [line.id, line]),
  );
  const waits = (line: Line) => !known.has(line.id) && line.text.trim() === "";
  const kept = lines.filter((line) => !waits(line));
  const waiting = lines.flatMap((line, index): WaitingLine[] =>
    waits(line) ? [{ line, after: lines[index - 1]?.id ?? null }] : [],
  );
  const positionOf = (id: string) => known.get(id)?.position ?? "";
  const staying = new Set(
    longestRising(
      kept.filter(({ id }) => known.has(id)),
      ({ id }) => positionOf(id),
    ),
  );
  const edits: ListEdit[] = [];
  let before: string | null = null;
  kept.forEach((line, index) => {
    let position = staying.has(line) ? positionOf(line.id) : null;
    if (position === null) {
      const next = kept.slice(index + 1).find((later) => staying.has(later));
      position = orderBetween(before, next ? positionOf(next.id) : null);
    }
    before = position;
    const markdown = markdownOf(line);
    const was = known.get(line.id);
    if (!was) {
      edits.push({ kind: "addLine", lineId: line.id, parentId: itemId, position, markdown });
      return;
    }
    if (was.markdown !== markdown) edits.push({ kind: "editLine", lineId: line.id, markdown });
    if (was.position !== position) {
      edits.push({ kind: "moveLine", lineId: line.id, parentId: itemId, position });
    }
  });
  const shown = new Set(lines.map(({ id }) => id));
  for (const id of known.keys()) {
    if (!shown.has(id)) edits.push({ kind: "deleteLine", lineId: id });
  }
  return { edits, waiting };
}

function lineOfStored(stored: StoredBudgetLine): Line {
  if (stored.kind === "line") return lineOf({ id: stored.line.id, markdown: stored.line.markdown });
  return { id: stored.item.id, kind: "budget", depth: 0, text: stored.item.title };
}

function storedPosition(section: BudgetSection, id: string): string {
  const stored = section.stored.get(id);
  if (!stored) return "";
  return stored.kind === "line" ? stored.line.position : stored.item.position;
}

function fitsTitle(text: string): boolean {
  return !/[\n\r]/.test(text) && Array.from(text.trim()).length <= itemTitleLimit;
}
