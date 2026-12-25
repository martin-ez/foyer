import { BudgetKind } from "./gen/foyer/documents/v1/budget_pb";
import { type Item, RepeatFrom } from "./gen/foyer/documents/v1/item_pb";
import { hasTime, type WhenValue } from "./item";
import { budgetRuleOf } from "./often";
import { formatRepeat, type SeriesRule } from "./repeat";

/** Every kind of budget item, in the order the Budget shows them. */
export const everyBudgetKind: readonly BudgetKind[] = [
  BudgetKind.INCOME,
  BudgetKind.EXPENSE,
  BudgetKind.DEBT,
  BudgetKind.SUBSCRIPTION,
  BudgetKind.BUDGET,
];

/** Whether a kind of budget item can be paid by hand: everything but Income, which is never paid,
 *  and a Budget, which is a limit rather than a payment. */
export function isPayable(kind: BudgetKind): boolean {
  return isDated(kind) && kind !== BudgetKind.INCOME;
}

/** Whether a kind of budget item is due on a day: everything but a Budget. */
export function isDated(kind: BudgetKind): boolean {
  return everyBudgetKind.includes(kind) && kind !== BudgetKind.BUDGET;
}

/** Whether something shows on Today and the calendar: a budget item does only while it's a bill
 *  paid by hand, and everything else always. */
export function showsOnDays({ budget, task }: Pick<Item, "budget" | "task">): boolean {
  return budget === undefined || task;
}

/** What a budget item comes to in a month, in its currency's minor units: a year's worth divided by
 *  12 and rounded to a whole unit, half up, where a week is a 52nd of a year. It's 0 when nothing
 *  can be counted, such as by a daily rule. */
export function monthlyAmount({ budget, repeat }: Pick<Item, "budget" | "repeat">): number {
  const rule = budgetRuleOf(repeat);
  const perYear = rule && timesAYear(rule);
  if (!budget || !perYear) return 0;
  return dividedRounded(Number(budget.amount) * perYear.times, perYear.years * 12);
}

/** How many times a rule comes in how many years, such as 52 in 1 for weekly, or null for a rule a
 *  budget item can't have. */
export function timesAYear(rule: SeriesRule): { times: number; years: number } | null {
  switch (rule.frequency) {
    case "daily":
      return null;
    case "weekly":
      return { times: 52 * Math.max(1, rule.days.length), years: rule.interval };
    case "monthly":
      return { times: rule.on && "days" in rule.on ? 24 : 12, years: rule.interval };
    case "yearly":
      return { times: 1, years: rule.interval };
  }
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

/** The largest amount a budget item can have, in the currency's minor units. */
export const budgetAmountLimit = 10_000_000_000_000;

/** Why the Budget can't hold an item like this, as a sentence, or null if it can. An amount of 0
 *  is one nobody has given yet. */
export function budgetItemProblem(item: BudgetItemValue): string | null {
  const { kind, amount, task, when, repeat, repeatFrom } = item;
  if (!everyBudgetKind.includes(kind))
    return "A budget item is Income, an Expense, a Debt, a Subscription or a Budget.";
  if (task && !isPayable(kind)) return "Only an Expense, a Debt or a Subscription is paid by hand.";
  if (isDated(kind) && !when) return "A budget item needs the date it's next due.";
  if (!isDated(kind) && when) return "A Budget has no date.";
  if (when && (hasTime(when) || when.ends !== "")) {
    return "A budget item is due on one day, at no time.";
  }
  if (repeatFrom !== RepeatFrom.SCHEDULE) return "A budget item comes on its rule's own dates.";
  return amountProblem(amount) ?? ruleProblem(kind, budgetRuleOf(repeat));
}

/** A budget item once it's another kind: Income and a Budget stop being paid by hand, and a Budget
 *  loses its date and comes monthly. `due` is the date a Budget takes when it becomes one that has
 *  a date. */
export function asBudgetKind(
  item: BudgetItemValue,
  kind: BudgetKind,
  due: string,
): BudgetItemValue {
  if (!everyBudgetKind.includes(kind)) return { ...item, kind };
  const date = due === "" ? null : { starts: due, ends: "", timeZone: "" };
  return {
    ...item,
    kind,
    task: item.task && isPayable(kind),
    when: isDated(kind) ? (item.when ?? date) : null,
    repeat: isDated(kind) ? item.repeat : ruleOfABudget,
  };
}

const ruleOfABudget = "FREQ=MONTHLY";

function amountProblem(amount: number): string | null {
  if (amount === 0) return null;
  if (!Number.isInteger(amount) || amount < 0) return "An amount must be more than nothing.";
  return amount > budgetAmountLimit ? "An amount can't be that large." : null;
}

function ruleProblem(kind: BudgetKind, rule: SeriesRule | null): string | null {
  if (!rule) return "Foyer can't count a budget item by this rule.";
  if (kind === BudgetKind.BUDGET) {
    return formatRepeat(rule) === ruleOfABudget ? null : "A Budget always comes monthly.";
  }
  const tooRarely = "Nothing in the budget comes less often than once a year.";
  switch (rule.frequency) {
    case "daily":
      return "Nothing in the budget comes more often than once a week.";
    case "weekly":
      if (rule.days.length > 0) return "A weekly budget item comes on its due date's weekday.";
      return rule.interval > 52 ? tooRarely : null;
    case "monthly":
      if (rule.on && "days" in rule.on && rule.interval > 1) {
        return "A budget item that comes twice a month comes every month.";
      }
      return rule.interval > 12 ? tooRarely : null;
    case "yearly":
      return rule.interval > 1 ? tooRarely : null;
  }
}

function dividedRounded(dividend: number, divisor: number): number {
  const quotient = Math.floor(dividend / divisor);
  const remainder = dividend - quotient * divisor;
  return remainder * 2 >= divisor ? quotient + 1 : quotient;
}
