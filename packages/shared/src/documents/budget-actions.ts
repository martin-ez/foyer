import { addMonths, monthOf } from "../dates";
import type { BudgetKind, DebtStatement } from "../gen/foyer/documents/v1/budget_pb";
import { type Item, RepeatFrom } from "../gen/foyer/documents/v1/item_pb";
import { LineKind } from "../gen/foyer/documents/v1/line_pb";
import { newId } from "../id";
import { type ChangeValue, change, type DocumentRow, placeAfter } from "./actions";
import { isDated } from "./budget";
import { nextDue, workOutDebt } from "./budget-plan";
import { latestStatements } from "./draft";
import { type BudgetOften, budgetRepeat, firstOn, repeatOnceDue } from "./often";
import type { Written } from "./writing";

/** The section of a kind of budget item, in the Budget `budgetId`, with its rows in order. */
export type KindRows = { budgetId: string; kind: BudgetKind; rows: readonly DocumentRow[] };

/** Starts a budget item without a name or an amount in the section of its kind, after a row, or for
 *  null, after the last item outside a heading. It comes monthly and is paid automatically, from the
 *  next first of a month. */
export function newBudgetItem(section: KindRows, after: string | null, today: string): Written {
  const itemId = newId();
  const { budgetId: parentId, kind, rows } = section;
  const { position, changes } = placeAfter(parentId, rows, itemId, after ?? lastLoose(rows));
  const due = firstDue(today);
  const value = {
    ...{ itemId, parentId, position, repeatFrom: RepeatFrom.SCHEDULE },
    ...(isDated(kind) ? { when: { starts: due } } : {}),
    repeat: budgetRepeat("monthly", due),
    budget: { kind },
  };
  return { id: itemId, changes: [...changes, change({ case: "itemCreate", value })] };
}

/** Starts a heading in the section of a kind, after a row, or for null, at its end. */
export function newBudgetHeading(section: KindRows, after: string | null, text = ""): Written {
  const lineId = newId();
  const { budgetId: parentId, kind: budgetKind, rows } = section;
  const last = after ?? rows.at(-1)?.id ?? null;
  const { position, changes } = placeAfter(parentId, rows, lineId, last);
  const value = { lineId, parentId, position, kind: LineKind.HEADING, text, budgetKind };
  return { id: lineId, changes: [...changes, change({ case: "lineCreate", value })] };
}

/** Changes how much a budget item comes to each time, or clears it with 0. */
export function changeAmount(itemId: string, amount: number): ChangeValue[] {
  return [change({ case: "budgetSetAmount", value: { itemId, amount: BigInt(amount) } })];
}

/** Moves a budget item within the section of its kind or into another's, which changes its kind:
 *  after a row there, or for null, after the last item outside a heading. A Budget that becomes
 *  something with a due date is due on the next first of a month. */
export function moveToKind(
  item: Item,
  section: KindRows,
  after: string | null,
  today: string,
): ChangeValue[] {
  const { budgetId: parentId, kind } = section;
  const others = section.rows.filter(({ id }) => id !== item.id);
  const { position, changes } = placeAfter(parentId, others, item.id, after ?? lastLoose(others));
  const due = isDated(kind) && !item.when ? firstDue(today) : "";
  const becomes = change({ case: "budgetSetKind", value: { itemId: item.id, kind, due } });
  const moves = change({ case: "move", value: { id: item.id, parentId, position } });
  return [...(item.budget?.kind === kind ? [] : [becomes]), ...changes, moves];
}

/** Changes how often a budget item comes, counted from when it's next due. */
export function changeOften(item: Item, often: BudgetOften, today: string): ChangeValue[] {
  const due = nextDue(item, today);
  const repeat = budgetRepeat(often, due);
  return [...setsDue(item, firstOn(repeat, due)), ...setsRepeat(item, repeat)];
}

/** Changes when a budget item is next due, and from then on, not only once. */
export function changeDue(item: Item, due: string, today: string): ChangeValue[] {
  const repeat = repeatOnceDue(item.repeat, nextDue(item, today), due);
  return [...setsDue(item, firstOn(repeat, due)), ...setsRepeat(item, repeat)];
}

/** Makes a budget item paid by hand, from its next due date on, or paid automatically. */
export function changePaidByHand(item: Item, byHand: boolean, today: string): ChangeValue[] {
  if (item.task === byHand) return [];
  const due = byHand ? setsDue(item, nextDue(item, today)) : [];
  return [...due, change({ case: "itemSetTask", value: { itemId: item.id, task: byHand } })];
}

/** Says what a Debt owes at the end of today, or its yearly rate from today, in hundredths of a
 *  percent, as a new statement. A rate alone keeps what's owed as worked out for today. */
export function changeOwed(
  item: Item,
  statements: Iterable<DebtStatement>,
  { balance, rate }: { balance?: number; rate?: number },
  today: string,
): { statementId: string; changes: ChangeValue[] } {
  const own = [...statements].filter(({ itemId }) => itemId === item.id);
  const owed = balance ?? workOutDebt(item, own, today)?.balance;
  const statementId = newId();
  const value = {
    ...{ statementId, itemId: item.id, on: today },
    balance: owed === undefined ? (latestStatements(own).at(-1)?.balance ?? 0n) : BigInt(owed),
    ...(rate === undefined ? {} : { rate }),
  };
  return { statementId, changes: [change({ case: "debtSetStatement", value })] };
}

/** What becomes of a budget item once the person writing its name leaves it, from what they typed: a
 *  number after the name is its amount, unless it has one. One they made and left without a name or
 *  an amount goes away. */
export function leaveBudgetItem(
  item: Item,
  typed: { title: string; amount: number | null },
  isNew: boolean,
): ChangeValue[] {
  const hasAmount = (item.budget?.amount ?? 0n) !== 0n;
  if (typed.title === "" && !hasAmount && isNew) {
    return [change({ case: "delete", value: { id: item.id } })];
  }
  if (hasAmount || typed.amount === null) return [];
  const names = change({ case: "itemSetTitle", value: { itemId: item.id, title: typed.title } });
  return [names, ...changeAmount(item.id, typed.amount)];
}

function firstDue(today: string): string {
  return today.endsWith("-01") ? today : addMonths(`${monthOf(today)}-01`, 1);
}

function lastLoose(rows: readonly DocumentRow[]): string | null {
  const heading = rows.findIndex((row) => row.is === "line");
  return rows[(heading < 0 ? rows.length : heading) - 1]?.id ?? null;
}

function setsDue(item: Item, due: string): ChangeValue[] {
  if (!item.when || item.when.starts === due) return [];
  return [change({ case: "itemSetWhen", value: { itemId: item.id, when: { starts: due } } })];
}

function setsRepeat(item: Item, repeat: string): ChangeValue[] {
  if (item.repeat === repeat) return [];
  const value = { itemId: item.id, repeat, repeatFrom: RepeatFrom.SCHEDULE };
  return [change({ case: "itemSetRepeat", value })];
}
