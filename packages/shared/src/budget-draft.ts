import { create, type MessageInitShape } from "@bufbuild/protobuf";
import { timestampMs } from "@bufbuild/protobuf/wkt";
import { addDays } from "./dates";
import {
  type BudgetDraftChange,
  BudgetDraftChangeKind,
  BudgetDraftChangeSchema,
  type BudgetDraftItemSchema,
  type BudgetDraftLineSchema,
  BudgetDraftStatementSchema,
  BudgetDraftTarget,
  type BudgetPlan,
} from "./gen/foyer/budget/v1/budget_pb";
import type { DebtStatement } from "./gen/foyer/debt/v1/debt_pb";
import type { Item } from "./gen/foyer/item/v1/item_pb";
import { BudgetKind } from "./gen/foyer/item/v1/item_pb";
import { occurrenceAfter, parseRepeat } from "./repeat";

/** The most characters a draft's name can have, counted as Unicode code points. */
export const budgetDraftNameLimit = 100;

/** Why a draft can't have this name, as a sentence, or null if it can. Expects the name trimmed. */
export function budgetDraftNameProblem(name: string): string | null {
  if (name === "") return "A draft's name can't be blank.";
  if (Array.from(name).length > budgetDraftNameLimit) {
    return `A draft's name can't be longer than ${budgetDraftNameLimit} characters.`;
  }
  return null;
}

/** A due date moved on by its rule to the first due date on or after `from`, or as it is when it's
 *  empty, already on or after `from`, or its rule can't count it. */
export function dueDateFrom(date: string, repeat: string, from: string): string {
  if (date === "" || date >= from) return date;
  const rule = parseRepeat(repeat);
  return (rule && occurrenceAfter(rule, date, addDays(from, -1))) ?? date;
}

/** The statements a plan keeps of each Debt: its latest, and when that one keeps the rate before,
 *  the latest before it that gives a rate. Of two on the same day, the one set later is the later,
 *  then the one with the larger id. */
export function latestStatements(statements: Iterable<DebtStatement>): DebtStatement[] {
  const byDebt = new Map<string, DebtStatement[]>();
  for (const statement of statements) {
    const debt = byDebt.get(statement.itemId);
    if (debt) debt.push(statement);
    else byDebt.set(statement.itemId, [statement]);
  }
  return [...byDebt.values()].flatMap((debt) => {
    const sorted = debt.sort(bySetting);
    const latest = sorted.at(-1);
    if (!latest) return [];
    if (latest.rate !== undefined) return [latest];
    const rated = sorted.findLast((statement) => statement.rate !== undefined);
    return rated ? [rated, latest] : [latest];
  });
}

/** The changes, with no id or draft yet, that put `earlier` back over `plan` as of `today`: adds,
 *  with ids from `newId` and a Debt's latest statement; edits, but to due dates that only moved on,
 *  and a bill paid by hand again due from `today`; and removals, but of lines that go with their
 *  item. */
export function changesBackTo(
  plan: BudgetPlan,
  earlier: BudgetPlan,
  today: string,
  newId: () => string,
): BudgetDraftChange[] {
  const items = new Map(plan.items.map((item) => [item.id, item]));
  const earlierItems = new Set(earlier.items.map(({ id }) => id));
  const lines = new Map(plan.lines.map((line) => [line.id, line]));
  const earlierLines = new Set(earlier.lines.map(({ id }) => id));
  const addedAs = new Map<string, string>();
  const changes: BudgetDraftChange[] = [];

  for (const then of earlier.items) {
    const now = items.get(then.id);
    if (now) {
      const item = itemChanges(now, then, today);
      if (item) changes.push(itemChange(then.id, BudgetDraftChangeKind.EDIT, item));
      continue;
    }
    const id = newId();
    addedAs.set(then.id, id);
    const item = itemAdded(then, dueDateFrom(then.date, then.repeat, today));
    if (then.budgetKind === BudgetKind.DEBT) item.statement = statementOf(then.id, earlier);
    changes.push(itemChange(id, BudgetDraftChangeKind.ADD, item));
  }
  for (const now of plan.items) {
    if (!earlierItems.has(now.id)) changes.push(removal(now.id, BudgetDraftTarget.ITEM));
  }

  for (const then of earlier.lines) {
    const now = lines.get(then.id);
    if (now) {
      const line: LineFields = {};
      if (then.markdown !== now.markdown) line.markdown = then.markdown;
      if (then.position !== now.position) line.position = then.position;
      if (Object.keys(line).length > 0) {
        changes.push(lineChange(then.id, BudgetDraftChangeKind.EDIT, line));
      }
      continue;
    }
    changes.push(
      lineChange(newId(), BudgetDraftChangeKind.ADD, {
        markdown: then.markdown,
        position: then.position,
        parentId: addedAs.get(then.parentId) ?? then.parentId,
        budgetKind: then.budgetKind,
      }),
    );
  }
  for (const now of plan.lines) {
    const goesWithItem = now.parentId !== "" && !earlierItems.has(now.parentId);
    if (!earlierLines.has(now.id) && !goesWithItem) {
      changes.push(removal(now.id, BudgetDraftTarget.LINE));
    }
  }
  return changes;
}

type ItemFields = MessageInitShape<typeof BudgetDraftItemSchema>;

type LineFields = MessageInitShape<typeof BudgetDraftLineSchema>;

function itemChanges(now: Item, then: Item, today: string): ItemFields | null {
  const item: ItemFields = {};
  if (then.title !== now.title) item.title = then.title;
  if (then.budgetKind !== now.budgetKind) item.budgetKind = then.budgetKind;
  if (then.amount !== now.amount) item.amount = then.amount;
  if (then.repeat !== now.repeat) item.repeat = then.repeat;
  if (then.paidByHand !== now.paidByHand) item.paidByHand = then.paidByHand;
  if (then.position !== now.position) item.position = then.position;
  const byHandAgain = then.paidByHand && !now.paidByHand;
  const from = !byHandAgain && now.date !== "" && now.date < today ? now.date : today;
  const date = dueDateFrom(then.date, then.repeat, from);
  if (date !== now.date) item.date = date;
  return Object.keys(item).length > 0 ? item : null;
}

function itemAdded(then: Item, date: string): ItemFields {
  return {
    title: then.title,
    budgetKind: then.budgetKind,
    amount: then.amount,
    repeat: then.repeat,
    date,
    paidByHand: then.paidByHand,
    position: then.position,
  };
}

function statementOf(itemId: string, plan: BudgetPlan): ItemFields["statement"] {
  const kept = latestStatements(plan.statements.filter((each) => each.itemId === itemId));
  const latest = kept.at(-1);
  if (!latest) return undefined;
  const rate = latest.rate ?? kept.find((each) => each.rate !== undefined)?.rate;
  return create(BudgetDraftStatementSchema, {
    on: latest.on,
    balance: latest.balance,
    ...(rate === undefined ? {} : { rate }),
  });
}

function itemChange(
  targetId: string,
  change: BudgetDraftChangeKind,
  item: ItemFields,
): BudgetDraftChange {
  return create(BudgetDraftChangeSchema, {
    targetId,
    target: BudgetDraftTarget.ITEM,
    change,
    fields: { case: "item", value: item },
  });
}

function lineChange(
  targetId: string,
  change: BudgetDraftChangeKind,
  line: LineFields,
): BudgetDraftChange {
  return create(BudgetDraftChangeSchema, {
    targetId,
    target: BudgetDraftTarget.LINE,
    change,
    fields: { case: "line", value: line },
  });
}

function removal(targetId: string, target: BudgetDraftTarget): BudgetDraftChange {
  return create(BudgetDraftChangeSchema, {
    targetId,
    target,
    change: BudgetDraftChangeKind.REMOVE,
  });
}

function bySetting(a: DebtStatement, b: DebtStatement): number {
  if (a.on !== b.on) return a.on < b.on ? -1 : 1;
  const setA = a.setAt ? timestampMs(a.setAt) : 0;
  const setB = b.setAt ? timestampMs(b.setAt) : 0;
  if (setA !== setB) return setA - setB;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}
