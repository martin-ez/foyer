import { BudgetKind } from "./gen/foyer/item/v1/item_pb";
import { formatRepeat, parseRepeat, type RepeatRule, type SeriesRule } from "./repeat";

/** What a budget item is, as the household stores it. */
export type BudgetKindName = "income" | "expense" | "debt" | "subscription" | "budget";

/** The kinds of budget item, in the order the Budget space's list shows them. */
export const budgetKinds: readonly BudgetKindName[] = [
  "income",
  "expense",
  "debt",
  "subscription",
  "budget",
];

const kindsByName: Record<BudgetKindName, BudgetKind> = {
  income: BudgetKind.INCOME,
  expense: BudgetKind.EXPENSE,
  debt: BudgetKind.DEBT,
  subscription: BudgetKind.SUBSCRIPTION,
  budget: BudgetKind.BUDGET,
};

/** The name of a kind of budget item, or null when it names none. */
export function budgetKindName(kind: BudgetKind): BudgetKindName | null {
  return budgetKinds.find((name) => kindsByName[name] === kind) ?? null;
}

/** The kind of budget item a name stands for. */
export function budgetKindNamed(name: BudgetKindName): BudgetKind {
  return kindsByName[name];
}

/** Whether a kind of budget item can be paid by hand: everything but Income, which is never paid,
 *  and a Budget, which is a limit rather than a payment. */
export function canBePaidByHand(kind: BudgetKindName): boolean {
  return kind !== "income" && kind !== "budget";
}

/** Whether a kind of budget item has a next due date: everything but a Budget. */
export function hasDueDate(kind: BudgetKindName): boolean {
  return kind !== "budget";
}

/** The largest amount a budget item can have, in the currency's minor units. */
export const budgetAmountLimit = 10_000_000_000_000;

/** Why a budget item can't have this amount, in the currency's minor units, as a sentence, or null
 *  if it can: a whole number, positive and at most `budgetAmountLimit`. */
export function budgetAmountProblem(amount: number | bigint): string | null {
  const value = Number(amount);
  if (!Number.isInteger(value) || value <= 0) return "An amount must be more than nothing.";
  if (value > budgetAmountLimit) return "An amount can't be that large.";
  return null;
}

/** The rule every Budget comes by: once a month. */
export const budgetRule = "FREQ=MONTHLY";

/** Why a budget item of this kind can't come by this rule, or null if it can: a Budget comes
 *  monthly; anything else weekly or every few weeks on its due date's weekday, monthly, twice a
 *  month, every few months up to 12, or yearly. */
export function budgetRepeatProblem(kind: BudgetKindName, repeat: string): string | null {
  return budgetRuleProblem(kind, parseRepeat(repeat));
}

/** Why a budget item of this kind can't come by a rule already read, as `budgetRepeatProblem` says,
 *  or null if it can. Null is for a rule that couldn't be read. */
export function budgetRuleProblem(kind: BudgetKindName, rule: SeriesRule | null): string | null {
  if (!rule) return "Foyer can't count a budget item by this rule.";
  if (kind === "budget") {
    return formatRepeat(rule) === budgetRule ? null : "A Budget always comes monthly.";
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

/** What an amount that comes by a rule comes to in a month, in the same minor units: what it comes
 *  to in a year, divided by 12 and rounded to a whole unit, half up. A week is a 52nd of a year.
 *  Null for a rule a budget item can't have, such as a daily one. */
export function monthlyAmount(amount: number | bigint, repeat: string): number | null {
  const rule = parseRepeat(repeat);
  return rule && monthlyAmountBy(rule, amount);
}

/** What an amount that comes by a rule already read comes to in a month, as `monthlyAmount` says. */
export function monthlyAmountBy(rule: RepeatRule, amount: number | bigint): number | null {
  const perYear = timesAYear(rule);
  if (!perYear) return null;
  return dividedRounded(Number(amount) * perYear.times, perYear.years * 12);
}

/** What each kind of budget item comes to in a month, and what all the money going out comes to:
 *  everything but Income. A kind's share of what goes out is its sum divided by `out`. Items whose
 *  rule can't be counted, and Debts paid off before the month, count as nothing. */
export type BudgetSums = Record<BudgetKindName, number> & { out: number };

/** A budget item as `budgetSums` counts it: `paidOff` when it's a Debt paid off before the month,
 *  as `paidOffBefore` says. */
export type CountedBudgetItem = {
  budgetKind: BudgetKindName;
  amount: number | bigint;
  repeat: string;
  paidOff?: boolean;
};

/** Adds up what budget items come to in a month, by kind, as `BudgetSums` describes. */
export function budgetSums(items: Iterable<CountedBudgetItem>): BudgetSums {
  return addUpBudget(
    [...items].map(({ budgetKind, amount, repeat, paidOff }) => ({
      budgetKind,
      monthly: budgetKind === "debt" && paidOff ? 0 : (monthlyAmount(amount, repeat) ?? 0),
    })),
  );
}

/** Adds up what's already been worked out for a month, by kind, as `BudgetSums` describes. */
export function addUpBudget(
  items: Iterable<{ budgetKind: BudgetKindName; monthly: number }>,
): BudgetSums {
  const sums: BudgetSums = { income: 0, expense: 0, debt: 0, subscription: 0, budget: 0, out: 0 };
  for (const { budgetKind, monthly } of items) {
    sums[budgetKind] += monthly;
    if (budgetKind !== "income") sums.out += monthly;
  }
  return sums;
}

/** How many times a rule comes in how many years, such as 52 in 1 for weekly, or null for a rule a
 *  budget item can't have. */
export function timesAYear(rule: RepeatRule): { times: number; years: number } | null {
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

function dividedRounded(dividend: number, divisor: number): number {
  const quotient = Math.floor(dividend / divisor);
  const remainder = dividend - quotient * divisor;
  return remainder * 2 >= divisor ? quotient + 1 : quotient;
}
