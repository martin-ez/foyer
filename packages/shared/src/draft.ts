import { create, type MessageInitShape } from "@bufbuild/protobuf";
import { timestampMs } from "@bufbuild/protobuf/wkt";
import { addDays } from "./dates";
import { BudgetKind, type DebtStatement } from "./gen/foyer/documents/v1/budget_pb";
import {
  type BudgetDraftChange,
  BudgetDraftChangeKind,
  BudgetDraftChangeSchema,
  type BudgetDraftItemSchema,
  type BudgetDraftLineSchema,
  type BudgetPlan,
} from "./gen/foyer/documents/v1/draft_pb";
import type { Item } from "./gen/foyer/documents/v1/item_pb";
import { budgetRuleOf } from "./often";
import { occurrenceAfter } from "./repeat";

/** The most characters a draft's name can have, counted as Unicode code points. */
export const draftNameLimit = 100;

/** Why a draft can't have this name, as a sentence, or null if it can. Expects the name trimmed. */
export function draftNameProblem(name: string): string | null {
  if (name === "") return "A draft's name can't be blank.";
  if (Array.from(name).length <= draftNameLimit) return null;
  return `A draft's name can't be longer than ${draftNameLimit} characters.`;
}

/** What to call the draft that puts the plan back as it was before `name` was made the plan. */
export function undoneDraftName(name: string): string {
  const undone = ", undone";
  return `${[...name].slice(0, draftNameLimit - undone.length).join("")}${undone}`;
}

/** A due date moved on by its rule to the first one on or after `from`, or as it is when it's
 *  empty, already on or after `from`, or its rule can't count it. */
export function dueFrom(due: string, repeat: string, from: string): string {
  if (due === "" || due >= from) return due;
  const rule = budgetRuleOf(repeat);
  return (rule && occurrenceAfter(rule, due, addDays(from, -1))) ?? due;
}

/** The statements a plan keeps of each Debt: its latest, and when that one keeps the rate before,
 *  the latest before it that gives a rate. Of two on the same day, the one set later is the later,
 *  then the one with the larger id. */
export function latestStatements(statements: Iterable<DebtStatement>): DebtStatement[] {
  const byDebt = new Map<string, DebtStatement[]>();
  for (const statement of statements) {
    byDebt.set(statement.itemId, [...(byDebt.get(statement.itemId) ?? []), statement]);
  }
  return [...byDebt.values()].flatMap((debt) => {
    const sorted = debt.sort(bySetting);
    const latest = sorted.at(-1);
    if (!latest) return [];
    const rated = sorted.findLast(({ rate }) => rate !== undefined);
    return rated && rated !== latest ? [rated, latest] : [latest];
  });
}

/** The changes, with no id or draft yet, that put `earlier` back over `plan` as of `today`: adds,
 *  with ids from `newId` and a Debt's latest statement; edits, but to due dates that only moved on;
 *  and removals, but of lines that go with their item. */
export function changesBackTo(
  plan: BudgetPlan,
  earlier: BudgetPlan,
  today: string,
  newId: () => string,
): BudgetDraftChange[] {
  const items = new Map(plan.items.map((item) => [item.id, item]));
  const lines = new Map(plan.lines.map((line) => [line.id, line]));
  const earlierItems = new Set(earlier.items.map(({ id }) => id));
  const earlierLines = new Set(earlier.lines.map(({ id }) => id));
  const addedAs = new Map<string, string>();
  const { ADD, EDIT, REMOVE } = BudgetDraftChangeKind;
  const changes: BudgetDraftChange[] = [];

  for (const then of earlier.items) {
    const now = items.get(then.id);
    if (now) {
      const values = itemChanges(now, then, today);
      if (Object.keys(values).length > 0) changes.push(itemChange(then.id, EDIT, values));
      continue;
    }
    const id = newId();
    addedAs.set(then.id, id);
    const statement =
      then.budget?.kind === BudgetKind.DEBT ? statementOf(then.id, earlier) : undefined;
    const due = dueFrom(dueOf(then), then.repeat, today);
    changes.push(itemChange(id, ADD, { ...valuesOf(then), due, ...(statement && { statement }) }));
  }
  for (const { id } of plan.items) {
    if (!earlierItems.has(id)) changes.push(itemChange(id, REMOVE, {}));
  }

  for (const then of earlier.lines) {
    const now = lines.get(then.id);
    if (now) {
      const values: LineValues = {};
      if (then.kind !== now.kind) values.kind = then.kind;
      if (then.text !== now.text) values.text = then.text;
      if (then.position !== now.position) values.position = then.position;
      if (Object.keys(values).length > 0) changes.push(lineChange(then.id, EDIT, values));
      continue;
    }
    const { kind, text, position, budgetKind } = then;
    const atTop = budgetKind !== BudgetKind.UNSPECIFIED;
    const parentId = atTop ? "" : (addedAs.get(then.parentId) ?? then.parentId);
    changes.push(lineChange(newId(), ADD, { kind, text, position, parentId, budgetKind }));
  }
  const planItems = new Set(items.keys());
  for (const { id, parentId } of plan.lines) {
    const goesWithItem = planItems.has(parentId) && !earlierItems.has(parentId);
    if (!earlierLines.has(id) && !goesWithItem) changes.push(lineChange(id, REMOVE, {}));
  }
  return changes;
}

type ItemValues = MessageInitShape<typeof BudgetDraftItemSchema>;

type LineValues = MessageInitShape<typeof BudgetDraftLineSchema>;

function dueOf(item: Item): string {
  return item.when?.starts ?? "";
}

/** The values of a budget item that a draft can set. */
export function valuesOf(item: Item) {
  return {
    title: item.title,
    kind: item.budget?.kind ?? BudgetKind.UNSPECIFIED,
    amount: item.budget?.amount ?? 0n,
    repeat: item.repeat,
    due: dueOf(item),
    task: item.task,
    position: item.position,
  };
}

function itemChanges(now: Item, then: Item, today: string): ItemValues {
  const was = valuesOf(now);
  const byHandAgain = then.task && !now.task;
  const from = !byHandAgain && was.due !== "" && was.due < today ? was.due : today;
  const wanted = { ...valuesOf(then), due: dueFrom(dueOf(then), then.repeat, from) };
  const changed = Object.entries(wanted).filter(
    ([name, value]) => value !== was[name as keyof typeof was],
  );
  return Object.fromEntries(changed);
}

function statementOf(itemId: string, plan: BudgetPlan): ItemValues["statement"] {
  const kept = latestStatements(plan.statements.filter((each) => each.itemId === itemId));
  const latest = kept.at(-1);
  if (!latest) return undefined;
  const rate = latest.rate ?? kept.at(0)?.rate;
  return { on: latest.on, balance: latest.balance, ...(rate === undefined ? {} : { rate }) };
}

function itemChange(
  targetId: string,
  kind: BudgetDraftChangeKind,
  value: ItemValues,
): BudgetDraftChange {
  return create(BudgetDraftChangeSchema, {
    targetId,
    change: kind,
    target: { case: "item", value },
  });
}

function lineChange(
  targetId: string,
  kind: BudgetDraftChangeKind,
  value: LineValues,
): BudgetDraftChange {
  return create(BudgetDraftChangeSchema, {
    targetId,
    change: kind,
    target: { case: "line", value },
  });
}

function bySetting(a: DebtStatement, b: DebtStatement): number {
  if (a.on !== b.on) return a.on < b.on ? -1 : 1;
  const setA = a.setAt ? timestampMs(a.setAt) : 0;
  const setB = b.setAt ? timestampMs(b.setAt) : 0;
  if (setA !== setB) return setA - setB;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}
