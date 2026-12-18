import { timestampMs } from "@bufbuild/protobuf/wkt";
import {
  addDays,
  type BudgetKindName,
  budgetAmountProblem,
  canBePaidByHand,
  type DebtStatementOn,
  type DebtWorkedOut,
  debtBalanceProblem,
  debtRateProblem,
  hasDueDate,
  type MonthlyOn,
  monthlyAmount,
  occurrenceAfter,
  parseRepeat,
  type RepeatRule,
  type Weekday,
  weekdayOn,
  workOutDebt,
} from "@foyer/shared";
import type { DebtStatement } from "@foyer/shared/gen/foyer/debt/v1/debt_pb";
import { describeAmount } from "./bills";

/** A field of a budget item that its document lets someone change. */
export type BudgetField = "amount" | "repeat" | "date" | "paid" | "balance" | "rate";

/** One line of a section of a budget item's document: a printed label and the value after it,
 *  which `changes` a field when tapped, or is only worked out. An `alert` is set in red. */
export type BudgetRow = {
  readonly label: string;
  readonly value: string;
  readonly changes: BudgetField | null;
  readonly unset?: boolean;
  readonly alert?: boolean;
};

/** A section of a budget item's document, under its printed name. */
export type BudgetRows = { readonly name: string; readonly rows: readonly BudgetRow[] };

/** The item's own fields, as its document reads them. */
export type BudgetItemFields = {
  readonly kind: BudgetKindName;
  readonly amount: bigint;
  readonly repeat: string;
  readonly date: string;
  readonly paidByHand: boolean;
};

/** The section of what a budget item comes to: Pay for Income, Payment for the others. Its
 *  amount, how often it comes, when it's next due and who pays it, where the kind has them, and
 *  what it comes to in a month when it doesn't come once a month. */
export function paymentRows(
  item: BudgetItemFields,
  currency: string,
  today: string,
  locale?: string,
): BudgetRows {
  const rows: BudgetRow[] = [
    { label: "Amount", value: describeAmount(item.amount, currency, locale), changes: "amount" },
    {
      label: "How often",
      value: describeHowOften(item.repeat, item.kind === "budget" ? "" : item.date, locale),
      changes: item.kind === "budget" ? null : "repeat",
    },
  ];
  if (hasDueDate(item.kind)) {
    const due = nextDue(item, today);
    const value = due === "" ? "Not set" : describeDue(due, today, locale);
    rows.push({ label: "Next due", value, changes: "date", unset: due === "" });
  }
  if (canBePaidByHand(item.kind)) {
    const value = item.paidByHand ? "By hand" : "Automatically";
    rows.push({ label: "Paid", value, changes: "paid" });
  }
  const rule = parseRepeat(item.repeat);
  const monthly = monthlyAmount(item.amount, item.repeat);
  if (rule && monthly !== null && !comesMonthly(rule)) {
    rows.push({
      label: "In a month",
      value: describeAmount(monthly, currency, locale),
      changes: null,
    });
  }
  return { name: item.kind === "income" ? "Pay" : "Payment", rows };
}

/** When `item` is next due on `today`: a bill paid by hand on its due date until it's ticked, even
 *  once past, and one paid automatically on its rule's first date from `today`. */
export function nextDue(item: BudgetItemFields, today: string): string {
  if (item.date === "" || item.paidByHand || item.date >= today) return item.date;
  const rule = parseRepeat(item.repeat);
  return (rule && occurrenceAfter(rule, item.date, addDays(today, -1))) ?? item.date;
}

/** What a Debt's document says of it: its balance on the day of the statement that counts today,
 *  and its yearly rate, then what Foyer works out from them for `today`. */
export type DebtRows = { readonly balance: BudgetRows; readonly workedOut: BudgetRows };

/** The Balance and Worked out sections of a Debt's document, from its `statements`, as they
 *  stand on `today`. Worked out holds nothing until a statement and a rate count. */
export function debtRows(
  item: BudgetItemFields,
  statements: readonly DebtStatementOn[],
  currency: string,
  today: string,
  locale?: string,
): DebtRows {
  const amount = (value: number | bigint) => describeAmount(value, currency, locale);
  const unit = 10 ** currencyDigits(currency);
  const estimate = (value: number) => amount(Math.round(value / unit) * unit);
  const latest = latestStatement(statements, today);
  const rate = latestRate(statements, today);
  const balance: BudgetRows = {
    name: "Balance",
    rows: [
      latest
        ? {
            label: "Balance",
            value: `${amount(latest.balance)} on ${describeDue(latest.on, today, locale)}`,
            changes: "balance",
          }
        : { label: "Balance", value: "Not set", changes: "balance", unset: true },
      rate === undefined
        ? { label: "Yearly rate", value: "Not set", changes: "rate", unset: true }
        : { label: "Yearly rate", value: describeRate(rate, locale), changes: "rate" },
    ],
  };
  const worked = workOutDebt(item, statements, today);
  return { balance, workedOut: { name: "Worked out", rows: worked ? workedRows(worked) : [] } };

  function workedRows({ balance: owed, payoff, thisMonth }: DebtWorkedOut): BudgetRow[] {
    const rows: BudgetRow[] = [{ label: "Balance today", value: estimate(owed), changes: null }];
    switch (payoff.kind) {
      case "paid-off":
        rows.push({
          label: "Paid off",
          value: owed === 0 ? "Paid off" : describeMonthShort(payoff.month, locale),
          changes: null,
        });
        if (owed > 0) {
          rows.push({ label: "Interest to pay", value: estimate(payoff.interest), changes: null });
        }
        break;
      case "never":
        rows.push({
          label: "Paid off",
          value: `Never: ${amount(payoff.payment)} doesn’t cover the ${estimate(payoff.interest)} of interest`,
          changes: null,
          alert: true,
        });
        break;
      case "not-within":
        rows.push({
          label: "Paid off",
          value: `Not within ${payoff.years} years`,
          changes: null,
        });
        break;
    }
    if (thisMonth && owed > 0) {
      rows.push({
        label: "This month",
        value: `${estimate(thisMonth.interest)} of the ${amount(thisMonth.payment)} is interest`,
        changes: null,
      });
    }
    return rows;
  }
}

/** What a Debt owes at the end of `today`, worked out from its statements and its payments since,
 *  or null when nothing can be worked out yet. */
export function balanceOn(
  debt: { amount: bigint; repeat: string; date: string },
  statements: readonly DebtStatementOn[],
  today: string,
): bigint | null {
  const worked = workOutDebt(debt, statements, today);
  return worked ? BigInt(worked.balance) : null;
}

/** A Debt's statements as `workOutDebt` reads them. */
export function statementsOf(
  itemId: string,
  statements: Iterable<DebtStatement>,
): DebtStatementOn[] {
  const of: DebtStatementOn[] = [];
  for (const statement of statements) {
    if (statement.itemId !== itemId) continue;
    const { id, on, balance, rate } = statement;
    const setAt = statement.setAt ? timestampMs(statement.setAt) : 0;
    of.push({ id, on, balance, rate, setAt });
  }
  return of;
}

/** The statement whose balance counts on `today`: the latest on or before it, of those on the same
 *  day the one set last, or else the earliest after it. */
export function latestStatement(
  statements: readonly DebtStatementOn[],
  today: string,
): DebtStatementOn | undefined {
  const sorted = [...statements].sort(bySetting);
  return sorted.findLast(({ on }) => on <= today) ?? sorted[0];
}

/** The yearly rate that counts on `today`, in hundredths of a percent: the latest given on or
 *  before it, or else the earliest given after it. */
export function latestRate(
  statements: readonly DebtStatementOn[],
  today: string,
): number | undefined {
  const rated = [...statements].filter(({ rate }) => rate !== undefined).sort(bySetting);
  return (rated.findLast(({ on }) => on <= today) ?? rated[0])?.rate;
}

/** The choices of how often a budget item comes, as its document offers them, each with the rule
 *  it comes by from its due date: its weekday, its day of the month, or its day and month. */
export type HowOften = { readonly label: string; readonly rule: (date: string) => RepeatRule };

/** How often a budget item can come, from every week to every year. */
export const howOftenChoices: readonly HowOften[] = [
  { label: "Every week", rule: () => ({ frequency: "weekly", interval: 1, days: [] }) },
  { label: "Every 2 weeks", rule: () => ({ frequency: "weekly", interval: 2, days: [] }) },
  {
    label: "Twice a month",
    rule: (date) => ({ frequency: "monthly", interval: 1, on: twiceAMonth(date) }),
  },
  { label: "Every month", rule: () => ({ frequency: "monthly", interval: 1, on: null }) },
  { label: "Every 3 months", rule: () => ({ frequency: "monthly", interval: 3, on: null }) },
  { label: "Every year", rule: () => ({ frequency: "yearly", interval: 1, on: null }) },
];

/** Which of `howOftenChoices` a rule is, by its label, or null when it's none of them, such as a
 *  rule on a weekday's place in the month. */
export function howOftenOf(repeat: string): string | null {
  const rule = parseRepeat(repeat);
  if (!rule) return null;
  if (rule.frequency === "weekly" && rule.days.length <= 1) {
    if (rule.interval === 1) return "Every week";
    if (rule.interval === 2) return "Every 2 weeks";
  }
  if (rule.frequency === "monthly") {
    if (rule.on && "days" in rule.on) return "Twice a month";
    if (rule.on && "weekday" in rule.on) return null;
    if (rule.interval === 1) return "Every month";
    if (rule.interval === 3) return "Every 3 months";
  }
  if (rule.frequency === "yearly" && rule.interval === 1) return "Every year";
  return null;
}

/** The two days of the month a bill due on `date` comes on twice a month: that day and the one two
 *  weeks from it, such as the 1st and the 15th, or the month's last day once past the 28th. */
export function twiceAMonth(date: string): { days: readonly [number, number] } {
  const day = Number(date.slice(8, 10)) || 1;
  const first = day <= 14 ? day : day - 14;
  const second = first + 14;
  return { days: [first, second > 28 ? -1 : second] };
}

/** How often a budget item comes, as its document says it, such as "Every month, on the 22nd" or
 *  "Every 2 weeks, on Tuesday", from its rule and, for what the rule leaves out, its due `date`. */
export function describeHowOften(repeat: string, date: string, locale?: string): string {
  const rule = parseRepeat(repeat);
  if (!rule) return "Not set";
  const every = (unit: string) =>
    rule.interval === 1 ? `Every ${unit}` : `Every ${rule.interval} ${unit}s`;
  const dated = date === "" ? null : date;
  switch (rule.frequency) {
    case "daily":
      return every("day");
    case "weekly": {
      const day = rule.days[0] ?? (dated ? weekdayOn(dated) : null);
      return day ? `${every("week")}, on ${weekdayName(day, locale)}` : every("week");
    }
    case "monthly": {
      const on: MonthlyOn | null = rule.on ?? (dated ? { day: Number(dated.slice(8, 10)) } : null);
      if (on && "days" in on) {
        return `Twice a month, on ${dayOfMonth(on.days[0])} and ${dayOfMonth(on.days[1])}`;
      }
      if (!on) return every("month");
      if ("day" in on) return `${every("month")}, on ${dayOfMonth(on.day)}`;
      const places = ["", "first", "second", "third", "fourth", "fifth"];
      const place = on.nth === -1 ? "last" : (places[on.nth] ?? `${on.nth}th`);
      return `${every("month")}, on the ${place} ${weekdayName(on.weekday, locale)}`;
    }
    case "yearly": {
      const on = rule.on ?? (dated ? { month: monthNumber(dated), day: dayNumber(dated) } : null);
      if (!on) return every("year");
      const day = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long" }).format(
        new Date(2001, on.month - 1, on.day),
      );
      return `${every("year")}, on ${day}`;
    }
  }
}

/** Whether a rule comes once every month, so what it comes to in a month is its amount. */
export function comesMonthly(rule: RepeatRule): boolean {
  return rule.frequency === "monthly" && rule.interval === 1 && !(rule.on && "days" in rule.on);
}

/** When a budget item due on `date` comes by `rule`, as the capture says it beside how often:
 *  "on Mondays", "on the 1st and the 15th", "on the 20th" or "on December 20". */
export function howOftenOn(rule: RepeatRule, date: string, locale?: string): string {
  switch (rule.frequency) {
    case "daily":
      return "";
    case "weekly":
      return `on ${weekdayName(rule.days[0] ?? weekdayOn(date), locale)}s`;
    case "monthly": {
      const on: MonthlyOn = rule.on ?? { day: dayNumber(date) };
      if ("days" in on) return `on ${dayOfMonth(on.days[0])} and ${dayOfMonth(on.days[1])}`;
      if ("day" in on) return `on ${dayOfMonth(on.day)}`;
      const places = ["", "first", "second", "third", "fourth", "fifth"];
      const place = on.nth === -1 ? "last" : (places[on.nth] ?? `${on.nth}th`);
      return `on the ${place} ${weekdayName(on.weekday, locale)}`;
    }
    case "yearly": {
      const { month, day } = rule.on ?? { month: monthNumber(date), day: dayNumber(date) };
      const said = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long" }).format(
        new Date(2001, month - 1, day),
      );
      return `on ${said}`;
    }
  }
}

/** A due day as a budget item's document says it, such as "Tue 22 Dec", with its year when it
 *  isn't `today`'s. */
export function describeDue(date: string, today: string, locale?: string): string {
  const sameYear = date.slice(0, 4) === today.slice(0, 4);
  return new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(new Date(Number(date.slice(0, 4)), monthNumber(date) - 1, dayNumber(date)));
}

function describeMonthShort(month: string, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { month: "short", year: "numeric" }).format(
    new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1),
  );
}

/** A yearly rate in hundredths of a percent as people read it, such as "19.9%". */
export function describeRate(rate: number, locale?: string): string {
  return new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 2 }).format(
    rate / 10_000,
  );
}

/** A yearly rate as typed in a field, such as "19.9", without its sign. */
export function rateAsTyped(rate: number): string {
  return String(rate / 100);
}

/** An amount in minor units as typed in a field, such as "250" or "12.50", without a symbol. */
export function amountAsTyped(amount: number | bigint, currency: string): string {
  const digits = currencyDigits(currency);
  const value = Number(amount) / 10 ** digits;
  return Number.isInteger(value) ? String(value) : value.toFixed(digits);
}

/** What was typed for an amount, in the currency's minor units, or why it can't be one. A symbol,
 *  spaces and commas between thousands are left out. */
export function parseAmount(
  typed: string,
  currency: string,
  { zero = false }: { zero?: boolean } = {},
): { amount: bigint } | { problem: string } {
  const digits = currencyDigits(currency);
  const plain = typed.replace(/[\s,]/g, "").replace(/^[^\d.]+/, "");
  const match = /^(\d+)(?:\.(\d*))?$/.exec(plain);
  if (!match) return { problem: "An amount is a number, as in 250 or 12.50." };
  const [, whole = "0", fraction = ""] = match;
  if (fraction.length > digits) {
    return {
      problem:
        digits === 0
          ? "This currency has no smaller units."
          : `An amount has at most ${digits} digits after the point.`,
    };
  }
  const amount =
    BigInt(whole) * 10n ** BigInt(digits) + BigInt(fraction.padEnd(digits, "0") || "0");
  const problem = zero ? debtBalanceProblem(amount) : budgetAmountProblem(amount);
  return problem ? { problem } : { amount };
}

/** What was typed for a yearly rate, in hundredths of a percent, or why it can't be one. */
export function parseRate(typed: string): { rate: number } | { problem: string } {
  const plain = typed.replace(/[\s%]/g, "");
  const match = /^(\d+)(?:\.(\d{0,2}))?$/.exec(plain);
  if (!match) return { problem: "A rate is a percentage, as in 19.9." };
  const [, whole = "0", fraction = ""] = match;
  const rate = Number(whole) * 100 + Number(fraction.padEnd(2, "0") || "0");
  const problem = debtRateProblem(rate);
  return problem ? { problem } : { rate };
}

function currencyDigits(currency: string): number {
  if (currency === "") return 2;
  try {
    return (
      new Intl.NumberFormat(undefined, { style: "currency", currency }).resolvedOptions()
        .maximumFractionDigits ?? 2
    );
  } catch {
    return 2;
  }
}

function bySetting(a: DebtStatementOn, b: DebtStatementOn): number {
  if (a.on !== b.on) return a.on < b.on ? -1 : 1;
  if (a.setAt !== b.setAt) return a.setAt - b.setAt;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function dayOfMonth(day: number): string {
  if (day === -1) return "the last day";
  const teen = day % 100 >= 11 && day % 100 <= 13;
  const suffix = teen ? "th" : (["th", "st", "nd", "rd"][day % 10] ?? "th");
  return `the ${day}${suffix}`;
}

const weekdayDates: Record<Weekday, number> = { MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6, SU: 7 };

function weekdayName(day: Weekday, locale: string | undefined): string {
  return new Intl.DateTimeFormat(locale, { weekday: "long" }).format(
    new Date(2024, 0, weekdayDates[day]),
  );
}

function monthNumber(date: string): number {
  return Number(date.slice(5, 7));
}

function dayNumber(date: string): number {
  return Number(date.slice(8, 10));
}
