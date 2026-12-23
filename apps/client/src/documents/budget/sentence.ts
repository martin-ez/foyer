import {
  amountWords,
  type DebtWorkedOut,
  isDated,
  isPayable,
  monthlyAmount,
  nextDue,
  oftenOf,
  roundAmountWords,
} from "@foyer/shared/documents";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import type { Item } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { dayWords, monthWords } from "../household/date-words";
import type { HouseholdView } from "../household/view";
import { debtOf } from "./budget-now";
import { oftenWords, rateWords, statementDay, type Two, two } from "./budget-words";
import { factsOfKind, type KindFacts } from "./kinds";

/** Words of a sentence, and whether an open draft writes them. */
export type Part = { words: string; isNew: boolean };

/** What a budget item is, for a sentence whose parts can be changed. */
export type Sentence = {
  kind: KindFacts & { isNew: boolean };
  /** How much it comes to each time, or null without an amount. */
  amount: (Two & { isNew: boolean }) | null;
  /** How often that is, which a Budget can't change. */
  often: Part & { isFixed: boolean };
  /** When it's next due, after words such as "next due", or null for one without a due date. */
  due: (Part & { after: string }) | null;
  /** How it's paid, or null for what nobody pays by hand. */
  paid: Part | null;
  /** What it comes to in a month, when that isn't what it comes to each time, or empty. */
  monthly: string;
  /** What a Debt owes, or null for anything else. */
  debt: DebtSentence | null;
};

/** What a Debt owes and its yearly rate, each null until someone says it; the day of the
 *  statement that says so; and when it's paid off, as a sentence, or empty while that can't be
 *  worked out. */
export type DebtSentence = {
  owes: Part | null;
  rate: Part | null;
  statement: string;
  ends: string;
};

/** What a budget item is on a day, in the words of its page. `isPaid` is whether someone just ticked
 *  it there. */
export function sentenceOf(
  view: HouseholdView,
  item: Item,
  { today, isPaid }: { today: string; isPaid: boolean },
): Sentence {
  const { kind, amount = 0n } = item.budget ?? { kind: BudgetKind.UNSPECIFIED };
  const currency = view.rows.household?.currency ?? "";
  const cash = (each: bigint) => amountWords(each, currency);
  const { draft } = view;
  const planned = draft?.plan.item(item.id);
  const isNew = (of: (each: Item) => string) =>
    draft !== null && (planned === undefined || of(planned) !== of(item));
  const kindName = (each: Item) => factsOfKind(each.budget?.kind ?? kind).name;
  const often = (each: Item) =>
    each.budget?.kind === BudgetKind.BUDGET ? "a month" : oftenWords(each.repeat);
  const due = (each: Item) => nextDue(each, today);
  const paid = (each: Item) => (each.task ? "paid by hand" : "paid automatically");
  const planAmount = planned?.budget?.amount ?? 0n;
  const inMonth = monthlyAmount(item);
  const isMonthly = kind === BudgetKind.BUDGET || oftenOf(item.repeat) === "monthly";
  return {
    kind: { ...factsOfKind(kind), isNew: isNew(kindName) },
    amount:
      amount === 0n
        ? null
        : {
            ...two(Number(amount), planAmount === 0n ? null : Number(planAmount), (each) =>
              cash(BigInt(each)),
            ),
            isNew: isNew((each) => cash(each.budget?.amount ?? 0n)),
          },
    often: {
      words: often(item),
      isNew: isNew(often),
      isFixed: kind === BudgetKind.BUDGET,
    },
    due:
      isDated(kind) && item.when
        ? {
            words: dayInSentence(due(item), today),
            isNew: isNew(due),
            after: dueIs(kind, due(item) < today, isPaid),
          }
        : null,
    paid: isPayable(kind) ? { words: paid(item), isNew: isNew(paid) } : null,
    monthly: amount === 0n || isMonthly ? "" : `That’s ${cash(BigInt(inMonth))} a month.`,
    debt: kind === BudgetKind.DEBT ? debtIn(view, item, today) : null,
  };
}

/** A day in the middle of a sentence, such as "today" or "Fri 1 Jan". */
export function dayInSentence(day: string, today: string): string {
  const words = dayWords(day, today);
  return words === "Today" || words === "Tomorrow" ? words.toLowerCase() : words;
}

function dueIs(kind: BudgetKind, isPast: boolean, isPaid: boolean): string {
  if (kind === BudgetKind.INCOME) return "next";
  if (isPaid) return "paid, next due";
  return isPast ? "was due" : "next due";
}

function debtIn(view: HouseholdView, item: Item, today: string): DebtSentence {
  const currency = view.rows.household?.currency ?? "";
  const { statement, worked, ...words } = debtWords(view, item, today);
  const { draft } = view;
  const plannedItem = draft?.plan.item(item.id);
  const planned = draft && plannedItem && debtWords(draft.plan, plannedItem, today);
  const isPaying = (item.budget?.amount ?? 0n) > 0n;
  const part = (name: "owes" | "rate"): Part | null => {
    const isNew = draft !== null && planned?.[name] !== words[name];
    return words[name] === null ? null : { words: words[name], isNew };
  };
  return {
    owes: part("owes"),
    rate: part("rate"),
    statement: statement ? statementDay(statement.on, today) : "",
    ends: words.balance === 0 ? "Paid off." : worked && isPaying ? endsIn(worked, currency) : "",
  };
}

function debtWords(view: HouseholdView, item: Item, today: string) {
  const { statement, rate, worked } = debtOf(view, item, today);
  const balance = worked?.balance ?? (statement && Number(statement.balance));
  const currency = view.rows.household?.currency ?? "";
  return {
    ...{ statement, worked, balance },
    owes: balance === null ? null : amountWords(balance, currency),
    rate: rate === null ? null : rateWords(rate),
  };
}

function endsIn({ payoff }: DebtWorkedOut, currency: string): string {
  switch (payoff.kind) {
    case "paid-off": {
      const month = monthWords(`${payoff.month}-01`);
      if (payoff.interest === 0) return `Paid off in ${month}.`;
      const interest = roundAmountWords(payoff.interest, currency);
      return `Paid off in ${month}, with ${interest} of interest still to come.`;
    }
    case "never":
      return "At this rate the payments never pay it off.";
    case "not-within":
      return `At this rate it takes more than ${payoff.years} years to pay it off.`;
  }
}
