import {
  type BudgetKindName,
  budgetAmountProblem,
  budgetKinds,
  budgetRule,
  budgetRuleProblem,
  canBePaidByHand,
  hasDueDate,
  monthlyAmountBy,
} from "../budget";
import { BudgetKind } from "../gen/foyer/documents/v1/budget_pb";
import { type Item, RepeatFrom } from "../gen/foyer/documents/v1/item_pb";
import { hasTime, type WhenValue } from "./item";
import { budgetRuleOf } from "./often";

const kindsByName: Record<BudgetKindName, BudgetKind> = {
  income: BudgetKind.INCOME,
  expense: BudgetKind.EXPENSE,
  debt: BudgetKind.DEBT,
  subscription: BudgetKind.SUBSCRIPTION,
  budget: BudgetKind.BUDGET,
};

/** The name that what's worked out for the Budget, such as `budgetSums`, takes a kind of budget
 *  item by, or null when it names none. */
export function budgetKindName(kind: BudgetKind): BudgetKindName | null {
  return budgetKinds.find((name) => kindsByName[name] === kind) ?? null;
}

/** Every kind of budget item, in the order the Budget shows them. */
export const everyBudgetKind: readonly BudgetKind[] = budgetKinds.map((name) => kindsByName[name]);

/** Whether a kind of budget item can be paid by hand. */
export function isPayable(kind: BudgetKind): boolean {
  const name = budgetKindName(kind);
  return name !== null && canBePaidByHand(name);
}

/** Whether a kind of budget item is due on a day. */
export function isDated(kind: BudgetKind): boolean {
  const name = budgetKindName(kind);
  return name !== null && hasDueDate(name);
}

/** Whether something shows on Today and the calendar: a budget item does only while it's a bill
 *  paid by hand, and everything else always. */
export function showsOnDays({ budget, task }: Pick<Item, "budget" | "task">): boolean {
  return budget === undefined || task;
}

/** What a budget item comes to in a month, in its currency's minor units, or 0 when nothing can
 *  be counted. */
export function monthlyAmount({ budget, repeat }: Pick<Item, "budget" | "repeat">): number {
  const rule = budgetRuleOf(repeat);
  return (budget && rule && monthlyAmountBy(rule, budget.amount)) ?? 0;
}

/** What a budget item is, with the parts of its item that depend on its kind. */
export type BudgetItemValue = {
  kind: BudgetKind;
  amount: number;
  task: boolean;
  when: WhenValue | null;
  repeat: string;
  repeatFrom: RepeatFrom;
};

/** What a budget item is now, as the rules of the Budget take it. */
export function budgetItemValue(item: Item): BudgetItemValue {
  return {
    kind: item.budget?.kind ?? BudgetKind.UNSPECIFIED,
    amount: Number(item.budget?.amount ?? 0n),
    task: item.task,
    when: item.when ?? null,
    repeat: item.repeat,
    repeatFrom: item.repeatFrom,
  };
}

/** Why the Budget can't hold an item like this, as a sentence, or null if it can. An amount of 0
 *  is one nobody has given yet. */
export function budgetItemProblem(item: BudgetItemValue): string | null {
  const kind = budgetKindName(item.kind);
  if (!kind) return "A budget item is Income, an Expense, a Debt, a Subscription or a Budget.";
  if (item.task && !canBePaidByHand(kind))
    return "Only an Expense, a Debt or a Subscription is paid by hand.";
  if (hasDueDate(kind) && !item.when) return "A budget item needs the date it's next due.";
  if (!hasDueDate(kind) && item.when) return "A Budget has no date.";
  if (item.when && (hasTime(item.when) || item.when.ends !== "")) {
    return "A budget item is due on one day, at no time.";
  }
  if (item.repeatFrom !== RepeatFrom.SCHEDULE)
    return "A budget item comes on its rule's own dates.";
  return (
    (item.amount === 0 ? null : budgetAmountProblem(item.amount)) ??
    budgetRuleProblem(kind, budgetRuleOf(item.repeat))
  );
}

/** A budget item once it's another kind: Income and a Budget stop being paid by hand, and a Budget
 *  loses its date and comes monthly. `due` is the date a Budget takes when it becomes one that has
 *  a date. */
export function asBudgetKind(
  item: BudgetItemValue,
  kind: BudgetKind,
  due: string,
): BudgetItemValue {
  const name = budgetKindName(kind);
  if (!name) return { ...item, kind };
  const dated = hasDueDate(name);
  const date = due === "" ? null : { starts: due, ends: "", timeZone: "" };
  return {
    ...item,
    kind,
    task: item.task && canBePaidByHand(name),
    when: dated ? (item.when ?? date) : null,
    repeat: dated ? item.repeat : budgetRule,
  };
}
