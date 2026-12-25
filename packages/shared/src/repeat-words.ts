import { parseRepeat } from "./item-repeat";
import { type BudgetOften, oftenOf } from "./often";
import type { MonthlyOn, SeriesRule, Weekday } from "./repeat";
import { isSameRule, type Repeating } from "./repeating";

/** How something repeats, such as "every 2 weeks on Mon and Thu" or "every 3 days after it’s
 *  ticked", without when it ends. */
export function ruleWords({ rule, fromTick }: Repeating): string {
  return `${scheduleWords(rule)}${fromTick ? " after it’s ticked" : ""}`;
}

/** When a rule comes, such as "every weekday" or "every month on the 21st". */
export function scheduleWords(rule: SeriesRule): string {
  const every = everyWords(rule);
  switch (rule.frequency) {
    case "daily":
      return every;
    case "weekly": {
      if (rule.days.length === 0) return every;
      if (rule.interval > 1)
        return `${every} on ${isWorkdays(rule) ? "weekdays" : daysWords(rule)}`;
      if (isEveryDay(rule)) return "every day";
      return `every ${isWorkdays(rule) ? "weekday" : daysWords(rule)}`;
    }
    case "monthly":
      return rule.on ? `${every} on ${dayOfMonthWords(rule.on)}` : every;
    case "yearly":
      return rule.on ? `${every} on ${dayOfYearWords(rule.on)}` : every;
  }
}

/** How often a rule comes, without the days it falls on, such as "every 2 weeks". */
export function everyWords({ frequency, interval }: SeriesRule): string {
  const unit = repeatUnits[frequency];
  return interval > 1 ? `every ${interval} ${unit}s` : `every ${unit}`;
}

/** How often a budget item comes, such as "every 2 weeks" or "twice a month". */
export function oftenWords(repeat: string): string {
  const often = oftenOf(repeat);
  if (often) return budgetOftenWords[often];
  const rule = parseRepeat(repeat);
  if (!rule) return "";
  const isOnDays = rule.frequency === "weekly" && rule.interval === 1 && rule.days.length > 0;
  return isOnDays ? `every ${listed(rule.days.map((day) => weekdayNames[day]))}` : everyWords(rule);
}

/** Which day of a month a rule falls on, such as "the 21st", "the third Monday" or "the last day". */
export function dayOfMonthWords(on: MonthlyOn): string {
  if ("weekday" in on) {
    const weekday = weekdayNames[on.weekday];
    return `the ${on.nth < 0 ? fromLast(-on.nth, weekday) : `${places[on.nth]} ${weekday}`}`;
  }
  const days = "days" in on ? on.days : [on.day];
  const [first = "", last] = days.map((day) => (day < 0 ? fromLast(-day, "day") : ordinal(day)));
  return `the ${first}${last ? ` and ${last.includes("day") ? "the " : ""}${last}` : ""}`;
}

/** Which day of a year a rule falls on, such as "21 Dec". */
export function dayOfYearWords({ month, day }: { month: number; day: number }): string {
  return `${day} ${months[month - 1]}`;
}

/** Whether a rule falls on every day of the week. */
export function isEveryDay(rule: SeriesRule): boolean {
  return isSameRule({ ...rule, interval: 1 }, { frequency: "daily", interval: 1 });
}

/** Whether a weekly rule falls on Monday to Friday. */
export function isWorkdays(rule: { days: Weekday[] }): boolean {
  return rule.days.join() === "MO,TU,WE,TH,FR";
}

/** Words one after another, such as "Mon, Wed and Fri". */
export function listed(words: string[]): string {
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

/** The names of the days of the week. */
export const weekdayNames: Record<Weekday, string> = {
  MO: "Monday",
  TU: "Tuesday",
  WE: "Wednesday",
  TH: "Thursday",
  FR: "Friday",
  SA: "Saturday",
  SU: "Sunday",
};

/** What a rule counts, one of them. */
export const repeatUnits: Record<SeriesRule["frequency"], string> = {
  daily: "day",
  weekly: "week",
  monthly: "month",
  yearly: "year",
};

/** How often something in the Budget comes, for each choice people have. */
export const budgetOftenWords: Record<BudgetOften, string> = {
  weekly: "every week",
  fortnightly: "every 2 weeks",
  twiceMonthly: "twice a month",
  monthly: "every month",
  quarterly: "every 3 months",
  yearly: "every year",
};

const places = ["", "first", "second", "third", "fourth", "fifth"];

const months = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

function daysWords({ days }: { days: Weekday[] }): string {
  const [day] = days;
  if (days.length === 7) return "every day";
  return days.length === 1 && day
    ? weekdayNames[day]
    : listed(days.map((each) => weekdayNames[each].slice(0, 3)));
}

function fromLast(place: number, what: string): string {
  return place === 1 ? `last ${what}` : `${places[place] ?? ordinal(place)} to last ${what}`;
}

function ordinal(day: number): string {
  const isTeen = day > 10 && day < 14;
  return `${day}${isTeen ? "th" : (["th", "st", "nd", "rd"][day % 10] ?? "th")}`;
}
