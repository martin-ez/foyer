import { type ChangeValue, change, type DocumentRow, placeAfter } from "./actions";
import { isDated, isPayable } from "./budget-item";
import { nextDue, workOutDebt } from "./budget-plan";
import { addMonths, monthOf } from "./dates";
import { latestStatements } from "./draft";
import type { BudgetKind, DebtStatement } from "./gen/foyer/documents/v1/budget_pb";
import { type Item, RepeatFrom } from "./gen/foyer/documents/v1/item_pb";
import { type Line, LineKind } from "./gen/foyer/documents/v1/line_pb";
import { newId } from "./id";
import { limitTitle } from "./item";
import { moveRows } from "./moving";
import { type BudgetOften, budgetRepeat, dueOnceMoved, firstOn, repeatOnceDue } from "./often";
import { plainText, textOf } from "./text";
import type { Written } from "./writing";

/** The section of a kind of budget item, in the Budget `budgetId`, with its rows in order. */
export type KindRows = { budgetId: string; kind: BudgetKind; rows: readonly DocumentRow[] };

/** What stands for the start of a kind's section, where the row that something goes after is asked. */
export const atStart = "";

/** Starts a budget item without an amount in the section of its kind, after a row, or for null,
 *  after the last item outside a heading. It comes monthly and is paid automatically, from the next
 *  first of a month. */
export function newBudgetItem(
  section: KindRows,
  after: string | null,
  today: string,
  title = "",
): Written {
  const itemId = newId();
  const { budgetId: parentId, kind, rows } = section;
  const { position, changes } = placeAfter(parentId, rows, itemId, after ?? lastLoose(rows));
  const due = firstDue(today);
  const value = {
    ...{ itemId, parentId, position, title, repeatFrom: RepeatFrom.SCHEDULE },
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

/** Moves rows to a kind, in order, after a row there, or for null, after the last item outside a
 *  heading. What needs a due date there is due on the next first of a month. A heading never changes
 *  kind, so a new one with its words takes its place. */
export function moveToKind(
  moved: readonly DocumentRow[],
  section: KindRows,
  after: string | null,
  today: string,
): ChangeValue[] {
  const { budgetId, kind } = section;
  const ids = new Set(moved.map(({ id }) => id));
  const others = section.rows.filter(({ id }) => !ids.has(id));
  const comeIn = moved.filter((row) => kindOf(row) !== kind);
  const items = comeIn.flatMap((row) => (row.is === "item" ? [row.item] : []));
  const headings = comeIn.flatMap((row) => (row.is === "line" ? [row.line] : []));
  const madeAgain = new Map(headings.map(({ id }) => [id, newId()]));
  const places = moveRows(
    { id: budgetId, rows: section.rows },
    moved.map(({ id }) => madeAgain.get(id) ?? id),
    after ?? lastLoose(others) ?? atStart,
  );
  const positions = new Map(
    places.flatMap((each) => (each.case === "move" ? [[each.value.id, each.value.position]] : [])),
  );
  const isNew = new Set(madeAgain.values());
  return [
    ...items.map(({ id: itemId, when }) => {
      const due = isDated(kind) && !when ? firstDue(today) : "";
      return change({ case: "budgetSetKind", value: { itemId, kind, due } });
    }),
    ...headings.map(({ id, kind: size, text }) => {
      const lineId = madeAgain.get(id) ?? "";
      const place = { parentId: budgetId, position: positions.get(lineId) ?? "" };
      const value = { lineId, ...place, kind: size, text, budgetKind: kind };
      return change({ case: "lineCreate", value });
    }),
    ...places.filter((each) => each.case !== "move" || !isNew.has(each.value.id)),
    ...headings.map(({ id }) => deletes(id)),
  ];
}

/** Puts a budget item back in the kind and the place it has here, with what the kind it was moved to
 *  since took from it. */
export function moveBack(item: Item, movedTo: BudgetKind): ChangeValue[] {
  const { id, parentId, position, budget, when, repeat, task } = item;
  const moves = change({ case: "move", value: { id, parentId, position } });
  if (!budget || budget.kind === movedTo) return [moves];
  const { kind } = budget;
  const lostDue = isDated(kind) && !isDated(movedTo);
  const due = lostDue ? (when?.starts ?? "") : "";
  const repeats = { itemId: id, repeat, repeatFrom: RepeatFrom.SCHEDULE };
  return [
    change({ case: "budgetSetKind", value: { itemId: id, kind, due } }),
    ...(lostDue ? [change({ case: "itemSetRepeat", value: repeats })] : []),
    ...(task && !isPayable(movedTo)
      ? [change({ case: "itemSetTask", value: { itemId: id, task } })]
      : []),
    moves,
  ];
}

/** Turns a heading into a budget item in the section of a kind: where it is in its own, and in
 *  another, after the last item outside a heading. */
export function headingToItem(heading: Line, section: KindRows, today: string): Written {
  const above = section.rows[section.rows.findIndex(({ id }) => id === heading.id) - 1];
  const rows = section.rows.filter(({ id }) => id !== heading.id);
  const stays = heading.budgetKind === section.kind;
  const after = stays ? (above?.id ?? atStart) : null;
  const title = limitTitle(plainText(heading.text)).trim();
  const { id, changes } = newBudgetItem({ ...section, rows }, after, today, title);
  return { id, changes: [...changes, deletes(heading.id)] };
}

/** Turns a budget item into a heading where it is. */
export function itemToHeading(item: Item, section: KindRows): Written {
  const above = section.rows[section.rows.findIndex(({ id }) => id === item.id) - 1];
  const rows = section.rows.filter(({ id }) => id !== item.id);
  const added = newBudgetHeading({ ...section, rows }, above?.id ?? atStart, textOf(item.title));
  return { id: added.id, changes: [...added.changes, deletes(item.id)] };
}

/** Changes how often a budget item comes, counted from when it's next due, or from `due`, another day
 *  that it's due on now. */
export function changeOften(
  item: Item,
  often: BudgetOften,
  today: string,
  due = nextDue(item, today),
): ChangeValue[] {
  const repeat = budgetRepeat(often, due);
  return [...setsDue(item, firstOn(repeat, due)), ...setsRepeat(item, repeat)];
}

/** Changes when a budget item is next due, and from then on, not only once. */
export function changeDue(item: Item, due: string, today: string): ChangeValue[] {
  const repeat = repeatOnceDue(item.repeat, nextDue(item, today), due);
  return [...setsDue(item, firstOn(repeat, due)), ...setsRepeat(item, repeat)];
}

/** Moves one of the dates a bill paid by hand is due on to another day, and from then on, not only
 *  once. The others still to pay move with it, so none is skipped. One that was paid stays. */
export function moveDue(item: Item, date: string, day: string): ChangeValue[] {
  const now = item.when?.starts ?? "";
  if (now === "" || date < now) return [];
  const { due, repeat } = dueOnceMoved(item.repeat, now, date, day);
  return [...setsDue(item, due), ...setsRepeat(item, repeat)];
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
    return [deletes(item.id)];
  }
  if (hasAmount || typed.amount === null) return [];
  const names = change({ case: "itemSetTitle", value: { itemId: item.id, title: typed.title } });
  return [names, ...changeAmount(item.id, typed.amount)];
}

function kindOf(row: DocumentRow): BudgetKind | undefined {
  return row.is === "item" ? row.item.budget?.kind : row.line.budgetKind;
}

function deletes(id: string): ChangeValue {
  return change({ case: "delete", value: { id } });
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
