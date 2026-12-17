import { budgetAmountLimit, timesAYear } from "./budget";
import { addDays, addMonths, daysBetween, monthOf } from "./dates";
import { isIsoDate } from "./page";
import { occurrenceAfter, parseRepeat, type RepeatRule } from "./repeat";

/** The highest yearly rate a Debt can have, in hundredths of a percent: 1,000%. */
export const debtRateLimit = 100_000;

/** How far ahead Foyer looks for the month a Debt is paid off, in years. */
export const debtHorizonYears = 100;

/** Why a Debt can't owe this balance, in the currency's minor units, as a sentence, or null if it
 *  can: a whole number, at least 0 and at most `budgetAmountLimit`. */
export function debtBalanceProblem(balance: number | bigint): string | null {
  const value = Number(balance);
  if (!Number.isInteger(value) || value < 0) return "A balance can't be less than nothing.";
  if (value > budgetAmountLimit) return "A balance can't be that large.";
  return null;
}

/** Why a Debt can't have this yearly rate, in hundredths of a percent, as a sentence, or null if
 *  it can: a whole number, at least 0 and at most `debtRateLimit`. */
export function debtRateProblem(rate: number): string | null {
  if (!Number.isInteger(rate) || rate < 0) return "A rate can't be less than nothing.";
  if (rate > debtRateLimit) return "A rate can't be more than 1,000% a year.";
  return null;
}

/** A Debt's statement, as `workOutDebt` reads it: its day, its balance in minor units, its yearly
 *  rate in hundredths of a percent or undefined to keep the one before, and when it was set, in
 *  milliseconds since 1970, which orders statements on the same day. */
export type DebtStatementOn = {
  id: string;
  on: string;
  balance: number | bigint;
  rate?: number | undefined;
  setAt: number;
};

/** What Foyer works out for a Debt on a day, in minor units: what's owed at the end of the day,
 *  the payments due in its month and how much of them is interest, or null when none is, and when
 *  it's paid off. */
export type DebtWorkedOut = {
  balance: number;
  thisMonth: { payment: number; interest: number } | null;
  payoff: DebtPayoff;
};

/** When a Debt is paid off: in the month of its last payment, as "2031-02", with the interest
 *  still to pay after the day; never, when a payment doesn't cover the interest it adds; or not
 *  within `debtHorizonYears` of the day. */
export type DebtPayoff =
  | { kind: "paid-off"; month: string; interest: number }
  | { kind: "never"; payment: number; interest: number }
  | { kind: "not-within"; years: number };

/** Works out a Debt on `today`, from the latest of its statements on or before that day and the
 *  payments due after the statement's day, on its rule's dates through its due date, ticked or not.
 *  Each payment adds the interest for the time it covers, at a twelfth of the yearly rate a month,
 *  rounded half up to a minor unit, then takes off the amount, or what's left on the last. Null
 *  when no statement is on or before the day, none of them gives a rate, or the Debt's rule or due
 *  date can't be counted. */
export function workOutDebt(
  debt: { amount: number | bigint; repeat: string; date: string },
  statements: Iterable<DebtStatementOn>,
  today: string,
): DebtWorkedOut | null {
  const rule = parseRepeat(debt.repeat);
  const perYear = rule && timesAYear(rule);
  if (!rule || !perYear || !isIsoDate(debt.date)) return null;
  const known = [...statements].filter(({ on }) => on <= today).sort(bySetting);
  const base = known.at(-1);
  const rate = known.findLast((statement) => statement.rate !== undefined)?.rate;
  if (!base || rate === undefined) return null;

  const amount = BigInt(debt.amount);
  const interestOn = (owed: bigint) =>
    dividedRounded(owed * BigInt(rate) * BigInt(perYear.years), 10_000n * BigInt(perYear.times));
  let owed = BigInt(base.balance);
  let owedToday = owed;
  let paidOffIn = owed === 0n ? monthOf(base.on) : null;
  let never = false;
  let interestLeft = 0n;
  const thisMonth = { payment: 0n, interest: 0n, due: false };
  const month = monthOf(today);
  const horizon = addMonths(today, debtHorizonYears * 12);
  for (const due of dueDatesAfter(rule, debt.date, base.on)) {
    if (paidOffIn !== null || (never && due > today && monthOf(due) > month)) break;
    if (due > horizon) {
      return {
        balance: Number(owedToday),
        thisMonth: numbers(thisMonth),
        payoff: { kind: "not-within", years: debtHorizonYears },
      };
    }
    const interest = interestOn(owed);
    if (interest >= amount) never = true;
    const payment = lesser(owed + interest, amount);
    owed += interest - payment;
    if (due <= today) owedToday = owed;
    else interestLeft += interest;
    if (monthOf(due) === month) {
      thisMonth.payment += payment;
      thisMonth.interest += interest;
      thisMonth.due = true;
    }
    if (owed === 0n) paidOffIn = monthOf(due);
  }
  const payoff: DebtPayoff = never
    ? { kind: "never", payment: Number(amount), interest: Number(interestOn(owedToday)) }
    : paidOffIn !== null
      ? { kind: "paid-off", month: paidOffIn, interest: Number(interestLeft) }
      : { kind: "not-within", years: debtHorizonYears };
  return { balance: Number(owedToday), thisMonth: numbers(thisMonth), payoff };
}

function bySetting(a: DebtStatementOn, b: DebtStatementOn): number {
  if (a.on !== b.on) return a.on < b.on ? -1 : 1;
  if (a.setAt !== b.setAt) return a.setAt - b.setAt;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function numbers({ payment, interest, due }: { payment: bigint; interest: bigint; due: boolean }) {
  return due ? { payment: Number(payment), interest: Number(interest) } : null;
}

/** The dates after `after` that a rule falls on, oldest first, counted from `anchor` both ways:
 *  the dates it fell on before `anchor` too, as if it had always come. */
function* dueDatesAfter(rule: RepeatRule, anchor: string, after: string): Generator<string> {
  const { aligned, start } = startOnOrBefore(rule, anchor, after);
  for (let last = after; ; ) {
    const next = occurrenceAfter(aligned, start, last);
    if (next === null) return;
    yield next;
    last = next;
  }
}

/** A day the rule falls on, or the first day of a month or year it falls in, on or before `day`,
 *  that it counts from as it counts from `anchor`, with the rule made to say what `anchor` gave it,
 *  such as its day of the month. */
function startOnOrBefore(
  rule: RepeatRule,
  anchor: string,
  day: string,
): { aligned: RepeatRule; start: string } {
  if (anchor <= day) return { aligned: rule, start: anchor };
  const [year, month, dayOfMonth] = anchor.split("-").map(Number) as [number, number, number];
  const [dayYear, dayMonth] = day.split("-").map(Number) as [number, number];
  const back = (units: number) => Math.ceil(units / rule.interval) * rule.interval;
  switch (rule.frequency) {
    case "daily":
    case "weekly": {
      const length = rule.frequency === "weekly" ? 7 : 1;
      const days = back(daysBetween(day, anchor) / length) * length;
      return { aligned: rule, start: addDays(anchor, -days) };
    }
    case "monthly": {
      const months = back((year - dayYear) * 12 + month - dayMonth);
      const start = addMonths(`${anchor.slice(0, 7)}-01`, -months);
      return { aligned: { ...rule, on: rule.on ?? { day: dayOfMonth } }, start };
    }
    case "yearly": {
      const start = `${String(year - back(year - dayYear)).padStart(4, "0")}-01-01`;
      return { aligned: { ...rule, on: rule.on ?? { month, day: dayOfMonth } }, start };
    }
  }
}

function lesser(a: bigint, b: bigint): bigint {
  return b < a ? b : a;
}

function dividedRounded(dividend: bigint, divisor: bigint): bigint {
  const quotient = dividend / divisor;
  return (dividend - quotient * divisor) * 2n >= divisor ? quotient + 1n : quotient;
}
