import {
  type BudgetKindName,
  budgetAmountProblem,
  budgetKinds,
  budgetRepeatProblem,
  budgetRule,
  canBePaidByHand,
  hasDueDate,
} from "../budget";
import { BudgetKind } from "../gen/foyer/documents/v1/budget_pb";
import { RepeatFrom } from "../gen/foyer/documents/v1/item_pb";
import { hasTime, type WhenValue } from "./item";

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

/** What a budget item is, with the parts of its item that depend on its kind. */
export type BudgetItemValue = {
  kind: BudgetKind;
  amount: number;
  task: boolean;
  when: WhenValue | null;
  repeat: string;
  repeatFrom: RepeatFrom;
};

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
    budgetRepeatProblem(kind, item.repeat)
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
