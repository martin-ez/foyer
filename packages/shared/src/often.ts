import { addDays, monthOf } from "./dates";
import { datesBack, formatRepeat, moveDates, parseRepeat, repeatOn } from "./item-repeat";
import { datesBefore, firstOccurrence, type SeriesRule } from "./repeat";

/** How often a budget item comes, of the choices people have. */
export type BudgetOften =
  | "weekly"
  | "fortnightly"
  | "twiceMonthly"
  | "monthly"
  | "quarterly"
  | "yearly";

/** Every choice of how often a budget item comes, the most often first. */
export const budgetOftens: readonly BudgetOften[] = [
  "weekly",
  "fortnightly",
  "twiceMonthly",
  "monthly",
  "quarterly",
  "yearly",
];

/** The rule a budget item comes by, or null for one the Budget can't count, such as one that ends:
 *  a Debt's end is worked out from what it owes. */
export function budgetRuleOf(repeat: string): SeriesRule | null {
  const rule = parseRepeat(repeat);
  if (!rule || rule.weekStart !== undefined) return null;
  return rule.until === undefined && rule.count === undefined ? rule : null;
}

/** The rule of something that comes this often and is next due on `due`, which gives its weekday or
 *  its day of the month. A month too short for that day has it on its last day. */
export function budgetRepeat(often: BudgetOften, due: string): string {
  const day = Number(due.slice(8));
  switch (often) {
    case "weekly":
    case "fortnightly":
      return formatRepeat({
        frequency: "weekly",
        interval: often === "weekly" ? 1 : 2,
        days: [],
      });
    case "twiceMonthly":
      return formatRepeat({ frequency: "monthly", interval: 1, on: { days: twiceAMonth(day) } });
    case "monthly":
    case "quarterly": {
      const interval = often === "monthly" ? 1 : 3;
      if (day > 28) return formatRepeat(repeatOn("monthly", due, interval));
      return formatRepeat({ frequency: "monthly", interval, on: null });
    }
    case "yearly":
      if (due.endsWith("-02-29")) return formatRepeat(repeatOn("yearly", due));
      return formatRepeat({ frequency: "yearly", interval: 1, on: null });
  }
}

/** Which choice of how often a rule is, or null when it's none of them, such as every 2 months. */
export function oftenOf(repeat: string): BudgetOften | null {
  const rule = budgetRuleOf(repeat);
  if (!rule) return null;
  const { frequency, interval } = rule;
  if (frequency === "weekly" && rule.days.length <= 1) {
    return interval === 1 ? "weekly" : interval === 2 ? "fortnightly" : null;
  }
  if (frequency === "monthly") {
    if (rule.on && "days" in rule.on) return "twiceMonthly";
    if (rule.on && "weekday" in rule.on) return null;
    return interval === 1 ? "monthly" : interval === 3 ? "quarterly" : null;
  }
  return frequency === "yearly" && interval === 1 ? "yearly" : null;
}

/** The first date a budget item's rule falls on, on or after a day. */
export function firstOn(repeat: string, day: string): string {
  const rule = budgetRuleOf(repeat);
  return (rule && firstOccurrence(rule, day)) ?? day;
}

/** The rule of a budget item once it's due on another day, from then on. */
export function repeatOnceDue(repeat: string, from: string, to: string): string {
  const rule = budgetRuleOf(repeat);
  if (!rule || from === to || isOnItsDay(rule, to)) return repeat;
  const often = oftenOf(repeat);
  return often ? budgetRepeat(often, to) : formatRepeat(moveDates(rule, from, from, to).rule);
}

/** When a budget item due on `due` is next due, and its rule, once one of its dates, `from`, moves to
 *  another day and all the others with it. As many are due before it as there were. */
export function dueOnceMoved(
  repeat: string,
  due: string,
  from: string,
  to: string,
): { due: string; repeat: string } {
  const moved = repeatOnceDue(repeat, from, to);
  const [rule, movedRule] = [budgetRuleOf(repeat), budgetRuleOf(moved)];
  if (!rule || !movedRule) return { due: to, repeat };
  return { due: datesBack(movedRule, to, datesBefore(rule, due, from)), repeat: moved };
}

function isOnItsDay(rule: SeriesRule, date: string): boolean {
  if (rule.frequency !== "monthly" || !rule.on || "weekday" in rule.on) return false;
  const day = Number(date.slice(8));
  const isLast = monthOf(addDays(date, 1)) !== monthOf(date);
  const days = "days" in rule.on ? rule.on.days : [rule.on.day];
  return days.some(
    (each) => each === day || (isLast && (each === -1 || (rule.orLastDay && each > day))),
  );
}

function twiceAMonth(day: number): [number, number] {
  const first = day <= 14 ? day : day - 14;
  const second = first + 14;
  return [first, second > 28 ? -1 : second];
}
