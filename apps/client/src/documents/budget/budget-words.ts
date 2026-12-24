import {
  amountWords,
  type BudgetOften,
  minorDigits,
  oftenOf,
  parseRepeat,
  roundAmountWords,
} from "@foyer/shared/documents";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import type { Item } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { dayInSentence, listed, longDayWords } from "../household/date-words";
import { everyWords, upperFirst, weekdayNames } from "../household/repeat-words";

/** An amount as the Budget shows it, and beside it what the plan has when a draft changes it. */
export type Two = { now: string; was: string | null };

/** An amount in words, and the plan's when a draft makes it say something else. */
export function two(now: number, was: number | null, words: (amount: number) => string): Two {
  const planned = was === null ? null : words(was);
  return { now: words(now), was: planned === words(now) ? null : planned };
}

/** What's left each month in words, and the plan's when a draft makes it say something else. More
 *  going out than coming in is over, by that much. */
export function leftWords(left: number, was: number | null, currency: string) {
  const size = (amount: number) => Math.round(Math.abs(amount) / 10 ** minorDigits(currency));
  const say = (amount: number) =>
    size(amount) === 0
      ? "Nothing"
      : `${roundAmountWords(Math.abs(amount), currency)}${amount < 0 ? " over" : ""}`;
  const isOver = left < 0 && size(left) > 0;
  const { now, was: planned } = two(left, was, say);
  return {
    now: now.replace(" over", ""),
    was: planned,
    rest: isOver ? "over each month" : "left each month",
    isOver,
  };
}

/** A share of a whole, from 0 to 1, such as "58%", or `least` for one that's under 1%. */
export function shareWords(share: number, least: string): string {
  return share < 0.01 ? least : `${Math.round(share * 100)}%`;
}

const words: Record<BudgetOften, { every: string; short: string }> = {
  weekly: { every: "every week", short: "Weekly" },
  fortnightly: { every: "every 2 weeks", short: "2 weeks" },
  twiceMonthly: { every: "twice a month", short: "Twice a month" },
  monthly: { every: "every month", short: "Monthly" },
  quarterly: { every: "every 3 months", short: "3 months" },
  yearly: { every: "every year", short: "Yearly" },
};

/** How often a budget item comes, as its sentence says it, such as "every 2 weeks". */
export function oftenWords(repeat: string): string {
  const often = oftenOf(repeat);
  return often ? words[often].every : otherWords(repeat);
}

/** When a bill is due, now and from then on, to follow its name: "is due Fri 1 Jan, then every
 *  month". */
export function dueWords({ when, repeat }: Pick<Item, "when" | "repeat">, today: string): string {
  return `is due ${dayInSentence(when?.starts ?? today, today)}, then ${oftenWords(repeat)}`;
}

/** How often a budget item comes, in as few words as a tool has room for, such as "2 weeks". */
export function shortOftenWords(repeat: string): string {
  const often = oftenOf(repeat);
  return often ? words[often].short : upperFirst(otherWords(repeat).replace(/^every /, ""));
}

/** How often a budget item's amount comes, after the amount, with what that makes in a month when it
 *  isn't the same, such as "every 3 months, $15 a month". */
export function eachTimeWords(
  { budget, repeat }: Pick<Item, "budget" | "repeat">,
  monthly: string,
) {
  const isMonthly = budget?.kind === BudgetKind.BUDGET || oftenOf(repeat) === "monthly";
  return isMonthly ? "a month" : `${oftenWords(repeat)}, ${monthly} a month`;
}

/** One of the choices of how often, as a button says it, such as "Every 2 weeks". */
export function oftenChoice(often: BudgetOften): string {
  return upperFirst(words[often].every);
}

/** A yearly rate from hundredths of a percent, such as "19.9%". */
export function rateWords(rate: number): string {
  return `${rateTyped(rate)}%`;
}

/** A yearly rate as someone types it, such as "19.9". */
export function rateTyped(rate: number): string {
  return String(rate / 100);
}

/** The day of a statement, such as "28 November", with its year when that isn't today's. */
export function statementDay(day: string, today: string): string {
  const [, ...date] = longDayWords(day).split(" ");
  const year = day.slice(0, 4);
  return `${date.join(" ")}${year === today.slice(0, 4) ? "" : ` ${year}`}`;
}

/** What a sum comes to in a month, spoken, such as "$3,325 a month". */
export function aMonth(amount: number, currency: string): string {
  return `${amountWords(amount, currency)} a month`;
}

/** How many changes a draft makes, in words. */
export function changesWords(changes: number): string {
  if (changes === 0) return "nothing changed yet";
  return `${changes} ${changes === 1 ? "change" : "changes"}`;
}

function otherWords(repeat: string): string {
  const rule = parseRepeat(repeat);
  if (!rule) return "";
  const isOnDays = rule.frequency === "weekly" && rule.interval === 1 && rule.days.length > 0;
  return isOnDays ? `every ${listed(rule.days.map((day) => weekdayNames[day]))}` : everyWords(rule);
}
