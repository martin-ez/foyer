import { timestampMs } from "@bufbuild/protobuf/wkt";
import { addUpBudget, type BudgetKindName, budgetKindName } from "../budget";
import { type DebtWorkedOut, wasPaidOffBefore, workOutDebtBy } from "../debt";
import { BudgetKind, type DebtStatement } from "../gen/foyer/documents/v1/budget_pb";
import type { BudgetPlan } from "../gen/foyer/documents/v1/draft_pb";
import type { Item } from "../gen/foyer/documents/v1/item_pb";
import { LineKind } from "../gen/foyer/documents/v1/line_pb";
import { byPosition } from "../order";
import type { DocumentRow } from "./actions";
import { everyBudgetKind, isPayable, monthlyAmount } from "./budget";
import { dueFrom } from "./draft";
import { budgetRuleOf } from "./often";

/** What the Budget holds: its items, its lines, at its top and in its items' documents, and its
 *  Debts' statements. */
export type PlanValue = {
  [Part in "items" | "lines" | "statements"]: Iterable<BudgetPlan[Part][number]>;
};

/** One kind's section of the Budget: its rows, headings among them, in order, and what its items
 *  come to in a month, in the currency's minor units. */
export type BudgetSection = { kind: BudgetKind; rows: readonly DocumentRow[]; sum: number };

/** The Budget as read on a day: a section for every kind, what comes in and what goes out in a
 *  month, what each item comes to, and the Debts paid off before that month, which come to nothing. */
export type BudgetReading = {
  sections: readonly BudgetSection[];
  income: number;
  out: number;
  monthly: ReadonlyMap<string, number>;
  paidOff: ReadonlySet<string>;
};

/** Reads the Budget on a day. What a draft takes out, `removed`, keeps its place and comes to
 *  nothing. */
export function readBudget(
  budgetId: string,
  { items, lines, statements }: PlanValue,
  today: string,
  removed: ReadonlySet<string> = new Set(),
): BudgetReading {
  const inKind = new Map<BudgetKind, DocumentRow[]>(everyBudgetKind.map((kind) => [kind, []]));
  const monthly = new Map<string, number>();
  const paidOff = new Set<string>();
  const counted: { budgetKind: BudgetKindName; monthly: number }[] = [];
  const ofDebts = [...statements];
  for (const item of items) {
    const budgetKind = item.budget && budgetKindName(item.budget.kind);
    if (!item.budget || !budgetKind || item.parentId !== budgetId) continue;
    const { id, position } = item;
    inKind.get(item.budget.kind)?.push({ is: "item", id, position, item });
    const worked = item.budget.kind === BudgetKind.DEBT ? workOutDebt(item, ofDebts, today) : null;
    if (wasPaidOffBefore(worked, today)) paidOff.add(id);
    monthly.set(id, paidOff.has(id) || removed.has(id) ? 0 : monthlyAmount(item));
    counted.push({ budgetKind, monthly: monthly.get(id) ?? 0 });
  }
  for (const line of lines) {
    if (line.parentId !== budgetId) continue;
    const { id, position, budgetKind } = line;
    inKind.get(budgetKind)?.push({ is: "line", id, position, line });
  }
  const sums = addUpBudget(counted);
  const sections = everyBudgetKind.map((kind) => {
    const name = budgetKindName(kind);
    return {
      kind,
      rows: (inKind.get(kind) ?? []).sort(byPosition),
      sum: name ? sums[name] : 0,
    };
  });
  return { sections, income: sums.income, out: sums.out, monthly, paidOff };
}

/** One part of a kind or of a heading: a heading with the rows under it, or a row outside one. It
 *  has what it comes to in a month, its share of the whole, from 0 to 1, and where that starts. */
export type BudgetPart = {
  row: DocumentRow;
  inside: readonly DocumentRow[];
  sum: number;
  share: number;
  start: number;
};

/** The parts of a kind's rows, or of a heading's, in order. */
export function partsOf(
  rows: readonly DocumentRow[],
  monthly: BudgetReading["monthly"],
): BudgetPart[] {
  const parts: { row: DocumentRow; inside: DocumentRow[]; sum: number }[] = [];
  let heading: (typeof parts)[number] | null = null;
  for (const row of rows) {
    const isInside: boolean = heading !== null && sizeOf(row) > sizeOf(heading.row);
    const sum = monthly.get(row.id) ?? 0;
    if (heading && isInside) {
      heading.inside.push(row);
      heading.sum += sum;
      continue;
    }
    const part = { row, inside: [], sum };
    parts.push(part);
    heading = row.is === "line" ? part : null;
  }
  const whole = parts.reduce((sum, part) => sum + part.sum, 0);
  let before = 0;
  return parts.map((part) => {
    const [share, start] = whole === 0 ? [0, 0] : [part.sum / whole, before / whole];
    before += part.sum;
    return { ...part, share, start };
  });
}

/** Where a heading or an item of the Budget is: its kind, and the headings it's under, the outermost
 *  first. Null for anything else. */
export function placeInBudget(
  { sections }: BudgetReading,
  id: string,
): { section: BudgetSection; headings: DocumentRow[]; rows: readonly DocumentRow[] } | null {
  for (const section of sections) {
    const index = section.rows.findIndex((row) => row.id === id);
    const row = section.rows[index];
    if (!row) continue;
    const headings: DocumentRow[] = [];
    let size = sizeOf(row);
    for (const above of section.rows.slice(0, index).reverse()) {
      if (above.is !== "line" || sizeOf(above) >= size) continue;
      headings.unshift(above);
      size = sizeOf(above);
    }
    const after = section.rows.slice(index + 1);
    const end = after.findIndex((each) => sizeOf(each) <= sizeOf(row));
    const rows = row.is === "line" ? after.slice(0, end < 0 ? undefined : end) : [];
    return { section, headings, rows };
  }
  return null;
}

/** What comes in each month, cut by where it goes: each kind of money going out as a share of the
 *  whole strip, from 0 to 1. The strip is as long as what comes in, or as what goes out when that's
 *  more, and then `incomeEnds` says where what comes in runs out. */
export function budgetStrip({ sections, income, out }: BudgetReading): {
  parts: { kind: BudgetKind; share: number }[];
  incomeEnds: number | null;
} {
  const whole = Math.max(income, out);
  const parts = sections
    .filter(({ kind, sum }) => kind !== BudgetKind.INCOME && sum > 0)
    .map(({ kind, sum }) => ({ kind, share: sum / whole }));
  return { parts, incomeEnds: out > income ? income / whole : null };
}

/** When a budget item is next due, or empty for one that isn't dated: a bill paid by hand on its own
 *  date until it's ticked, and anything else on its rule's first date that hasn't passed. */
export function nextDue(item: Pick<Item, "when" | "repeat" | "task">, today: string): string {
  const due = item.when?.starts ?? "";
  return item.task ? due : dueFrom(due, item.repeat, today);
}

/** The bills paid by hand among some items, in the Budget's order: by kind, then by position. */
export function billsInOrder(items: Iterable<Item>): Item[] {
  const place = ({ budget }: Item) => (budget ? everyBudgetKind.indexOf(budget.kind) : -1);
  return [...items]
    .filter(({ budget, task }) => budget && task && isPayable(budget.kind))
    .sort((a, b) => place(a) - place(b) || byPosition(a, b));
}

type Debt = Pick<Item, "id" | "budget" | "repeat" | "when">;

const workedOut = new WeakMap<
  Debt,
  { today: string; own: readonly DebtStatement[]; worked: DebtWorkedOut | null }
>();

/** What Foyer works out for a Debt on a day from its statements and its payments since, or null
 *  until it has a balance and a rate. It keeps the answer for the same item, statements and day, so
 *  an item and its statements are replaced when they change, never changed themselves. */
export function workOutDebt(
  item: Debt,
  statements: Iterable<DebtStatement>,
  today: string,
): DebtWorkedOut | null {
  const own = [...statements].filter(({ itemId }) => itemId === item.id);
  const known = workedOut.get(item);
  const isSame =
    known?.today === today &&
    known.own.length === own.length &&
    known.own.every((statement, at) => statement === own[at]);
  if (isSame) return known.worked;
  const worked = workOut(item, own, today);
  workedOut.set(item, { today, own, worked });
  return worked;
}

function workOut(item: Debt, own: DebtStatement[], today: string): DebtWorkedOut | null {
  const rule = budgetRuleOf(item.repeat);
  if (!rule || !item.budget) return null;
  const statements = own.map(({ id, on, balance, rate, setAt }) => {
    return { id, on, balance, rate, setAt: setAt ? timestampMs(setAt) : 0 };
  });
  const debt = { amount: item.budget.amount, date: item.when?.starts ?? "" };
  return workOutDebtBy(rule, debt, statements, today);
}

function sizeOf(row: DocumentRow): number {
  if (row.is === "item") return 3;
  return row.line.kind === LineKind.HEADING ? 1 : 2;
}
