import { create } from "@bufbuild/protobuf";
import {
  amountWords,
  type BudgetPart,
  type BudgetReading,
  budgetStrip,
  type DocumentRow,
  type KindRows,
  latestStatements,
  monthlyAmount,
  partsOf,
  placeInBudget,
  plainText,
  readBudget,
  roundAmountWords,
  titleAndAmount,
  workOutDebt,
} from "@foyer/shared/documents";
import {
  BudgetItemSchema,
  BudgetKind,
  type DebtStatement,
} from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import type { Item } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import type { HouseholdView } from "../household/view";
import { planOf } from "../sync/rows";
import { aMonth, leftWords, shareWords, type Two, two } from "./budget-words";
import { budgetPageId, factsOfKind, type KindFacts, kindAt } from "./kinds";

/** The Budget on a day: what it comes to with the draft that's open, and what the plan does. */
export type BudgetNow = {
  id: string;
  currency: string;
  today: string;
  reading: BudgetReading;
  /** The plan under a draft, or null when nothing is laid over it. */
  planned: BudgetReading | null;
  /** What an open draft takes out. */
  removed: ReadonlySet<string>;
};

const read = new WeakMap<HouseholdView, BudgetNow | null>();

/** The Budget of a household on a day, or null until the device has it. */
export function budgetOf(view: HouseholdView, today: string): BudgetNow | null {
  const known = read.get(view);
  if (known !== undefined && (known === null || known.today === today)) return known;
  const now = budgetIn(view, today);
  read.set(view, now);
  return now;
}

function budgetIn(view: HouseholdView, today: string): BudgetNow | null {
  const id = view.budget?.id;
  if (id === undefined) return null;
  const { draft } = view;
  const marks = [...(draft?.marks ?? [])];
  const removed = new Set(marks.filter(([, mark]) => mark === "removed").map(([key]) => key));
  return {
    id,
    currency: view.rows.household?.currency ?? "",
    today,
    reading: readBudget(id, planOf(view.rows, id), today, removed),
    planned: draft ? readBudget(id, planOf(draft.plan.rows, id), today) : null,
    removed,
  };
}

/** The rows of a kind, for a change that puts something among them. */
export function rowsOfKind({ id, reading }: BudgetNow, kind: BudgetKind): KindRows {
  const rows = reading.sections.find((section) => section.kind === kind)?.rows ?? [];
  return { budgetId: id, kind, rows };
}

/** The rows one of the Budget's pages lists, kind by kind: all of them on the first, one kind's on
 *  its own, and what's under a heading on the heading's. */
export function listedOn(
  { reading }: BudgetNow,
  pageId: string,
): { kind: BudgetKind; rows: readonly DocumentRow[] }[] {
  const { sections } = reading;
  if (pageId === budgetPageId) return [...sections];
  const kind = kindAt(pageId)?.kind;
  if (kind !== undefined) return sections.filter((section) => section.kind === kind);
  const place = placeInBudget(reading, pageId);
  return place ? [{ kind: place.section.kind, rows: place.rows }] : [];
}

/** What a sum says: the amount, with the plan's when a draft changes it, and its share of what goes
 *  out, or nothing for what comes in. */
export type SumFacts = Two & { share: string };

/** What a kind comes to in a month. */
export function sumOfKind(budget: BudgetNow, kind: BudgetKind): SumFacts {
  const { reading, planned, currency } = budget;
  const sum = sumIn(reading, kind);
  const was = planned && sumIn(planned, kind);
  const isShare = kind !== BudgetKind.INCOME && sum > 0;
  return {
    ...two(sum, was, (amount) => roundAmountWords(amount, currency)),
    share: isShare ? shareWords(sum / reading.out, "under 1%") : "",
  };
}

/** What everything under a heading comes to in a month. */
export function sumOfHeading(budget: BudgetNow, id: string): SumFacts {
  const { reading, planned, currency } = budget;
  const words = (amount: number) => roundAmountWords(amount, currency);
  return { ...two(sumUnder(reading, id), wasUnder(planned, id), words), share: "" };
}

/** What the strip shows: a part for each kind of money going out, as a share of the whole strip,
 *  with what it says, and where what comes in ends once more goes out. */
export type StripFacts = {
  parts: (KindFacts & { share: number; says: string })[];
  incomeEnds: number | null;
};

/** The strip of what comes in, cut by where it goes. It has no parts while nothing goes out. */
export function stripOf({ reading, currency }: BudgetNow): StripFacts {
  const { parts, incomeEnds } = budgetStrip(reading);
  return {
    parts: parts.map(({ kind, share }) => {
      const facts = factsOfKind(kind);
      const says = `${facts.name}, ${aMonth(sumIn(reading, kind), currency)}`;
      return { ...facts, share, says };
    }),
    incomeEnds,
  };
}

/** How much is left each month, or null while nothing comes in or goes out. */
export function leftOf({ reading, planned, currency }: BudgetNow) {
  const isNothing = reading.income + reading.out === 0;
  if (isNothing) return null;
  return leftWords(reading.income - reading.out, planned && planned.income - planned.out, currency);
}

/** What goes out in a month, with the plan's when a draft changes it. */
export function outOf({ reading, planned, currency }: BudgetNow): Two {
  return two(reading.out, planned?.out ?? null, (amount) => roundAmountWords(amount, currency));
}

/** Where a row's bar starts and how far it goes, from 0 to 1, with its share in words, in the colour
 *  of its kind. */
export type Bar = { start: number; share: number; says: string; hue: KindFacts["hue"] };

/** What a row of the Budget shows. */
export type RowFacts = {
  is: "item" | "heading";
  name: string;
  /** Whether a draft gives it its name, adds it, or takes it out. */
  isNew: boolean;
  isAdded: boolean;
  isRemoved: boolean;
  /** The kind the plan has it in, when a draft moves it to another. */
  from: string | null;
  /** What it comes to in a month, or null for a heading that has nothing to show for it. */
  amount: (Two & { says: "amount" | "none" | "paidOff" }) | null;
  bar: Bar | null;
  /** Whether others on the page have bars, so that their amounts line up. */
  hasBars: boolean;
};

/** What a row shows on one of the Budget's pages, or null when it isn't in the Budget. */
export function rowFacts(budget: BudgetNow, id: string, pageId: string): RowFacts | null {
  const { reading, planned, removed, currency } = budget;
  const place = placeInBudget(reading, id);
  const row = place?.section.rows.find((each) => each.id === id);
  if (!place || !row) return null;
  const { kind } = place.section;
  const plannedPlace = planned && placeInBudget(planned, id);
  const plannedRow = plannedPlace?.section.rows.find((each) => each.id === id);
  const [name, plannedName] = [nameOf(row), plannedRow && nameOf(plannedRow)];
  const cash = (amount: number) => amountWords(amount, currency);
  const isRemoved = removed.has(id);
  const parts = partsOn(budget, pageId);
  const part = parts.find((each) => each.row.id === id);
  const hasBars = parts.filter(({ sum }) => sum > 0).length > 1;
  const isMoved = plannedPlace && plannedPlace.section.kind !== kind;
  const facts = {
    name,
    isNew: planned !== null && !isRemoved && plannedName !== name,
    isAdded: planned !== null && !isRemoved && !plannedRow,
    isRemoved,
    from: isMoved ? factsOfKind(plannedPlace.section.kind).name : null,
    bar:
      hasBars && part && part.sum > 0
        ? {
            start: part.start,
            share: part.share,
            says: shareWords(part.share, "<1%"),
            hue: factsOfKind(kind).hue,
          }
        : null,
    hasBars,
  };
  if (row.is === "line") {
    const sum = part && two(part.sum, wasUnder(planned, id), cash);
    const isShown = sum && (part.sum > 0 || sum.was !== null);
    return { ...facts, is: "heading", amount: isShown ? { ...sum, says: "amount" } : null };
  }
  const was = plannedRow && planned ? (planned.monthly.get(id) ?? 0) : null;
  const now = isRemoved ? (was ?? 0) : (reading.monthly.get(id) ?? 0);
  const says = reading.paidOff.has(id)
    ? "paidOff"
    : (row.item.budget?.amount ?? 0n) === 0n
      ? "none"
      : "amount";
  return { ...facts, is: "item", amount: { ...two(now, was, cash), says } };
}

function partsOn(budget: BudgetNow, pageId: string): BudgetPart[] {
  if (pageId === budgetPageId) return [];
  const [list] = listedOn(budget, pageId);
  return partsOf(list?.rows ?? [], budget.reading.monthly);
}

/** What someone's typing after the name of an item without an amount comes to in a month, in words,
 *  or null while it isn't an amount. */
export function typedMonthly(view: HouseholdView, id: string, typed: string): string | null {
  const item = view.item(id);
  const currency = view.rows.household?.currency ?? "";
  if (item?.budget?.amount !== 0n) return null;
  const { amount } = titleAndAmount(typed, currency);
  return amount === null ? null : amountWords(monthlyWith(item, amount), currency);
}

/** What a budget item would come to in a month with another amount each time. */
export function monthlyWith(item: Item, amount: number): number {
  const kind = item.budget?.kind ?? BudgetKind.UNSPECIFIED;
  const budget = create(BudgetItemSchema, { kind, amount: BigInt(amount) });
  return monthlyAmount({ repeat: item.repeat, budget });
}

/** What Foyer works out of a Debt on a day, with the statement and the rate it does it from. */
export function debtOf(view: HouseholdView, item: Item, today: string) {
  const own = [...view.rows.debtStatement.values()].filter(
    ({ itemId, on }) => itemId === item.id && on <= today,
  );
  const [first, last = first] = latestStatements(own);
  return {
    statement: last ?? null,
    rate: last?.rate ?? first?.rate ?? null,
    worked: workOutDebt(item, own, today),
  };
}

/** The statement of a Debt that someone can take back: its last one, or while a draft is open, only
 *  the one the draft sets, since the plan's stay whatever the household tries out. */
export function statementToTakeBack(
  view: HouseholdView,
  item: Item,
  today: string,
): DebtStatement | null {
  const { draft } = view;
  if (!draft) return debtOf(view, item, today).statement;
  const planned = draft.plan.rows.debtStatement;
  const own = [...view.rows.debtStatement.values()].filter(({ itemId }) => itemId === item.id);
  return own.find((each) => planned.get(each.id) !== each) ?? null;
}

function sumIn({ sections }: BudgetReading, kind: BudgetKind): number {
  return sections.find((section) => section.kind === kind)?.sum ?? 0;
}

function sumUnder(reading: BudgetReading, id: string): number {
  const rows = placeInBudget(reading, id)?.rows ?? [];
  return rows.reduce((sum, row) => sum + (reading.monthly.get(row.id) ?? 0), 0);
}

function wasUnder(planned: BudgetReading | null, id: string): number | null {
  return planned && placeInBudget(planned, id) ? sumUnder(planned, id) : null;
}

function nameOf(row: DocumentRow): string {
  return row.is === "item" ? row.item.title : plainText(row.line.text);
}
