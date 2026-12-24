import {
  afterTick,
  currentOccurrence,
  datesPassed,
  dayOf,
  isSameRule,
  type MonthlyOn,
  occurrencesAfter,
  onceRepeating,
  type Repeating,
  repeatingOf,
  type SeriesHistory,
  type SeriesItem,
  type SeriesRule,
  shownIn,
  timeOf,
  type Weekday,
  type WhenValue,
} from "@foyer/shared/documents";
import {
  countWords,
  dateWords,
  listed,
  monthInShort,
  timeWords,
  weekdayOf,
  whenWords,
} from "./date-words";
import type { Clock } from "./view";

/** How something repeats, such as "every 2 weeks on Mon and Thu" or "every 3 days after it’s
 *  ticked", without when it ends. */
export function ruleWords({ rule, fromTick }: Repeating): string {
  return `${scheduleWords(rule)}${fromTick ? " after it’s ticked" : ""}`;
}

/** When a rule ends, to follow its other words: ", until 21 Mar", ", 10 times", or nothing. */
export function endingWords({ until, count }: SeriesRule, today: string): string {
  if (until !== undefined) return `, until ${dateWords(until, today)}`;
  return count === undefined ? "" : `, ${countWords(count, "time")}`;
}

/** How an item repeats, to follow its date in a list, such as "every Monday, until 5 Jan". A day of
 *  the month or of the year is left out, since its date says it. */
export function repeatWords(item: SeriesItem, today: string): string {
  const repeating = repeatingOf(item);
  return repeating ? listedWords(repeating) + endingWords(repeating.rule, today) : "";
}

/** How something repeats, in as few words as a field has room for, such as "Mondays" or "2 weeks". */
export function shortRepeatWords(repeating: Repeating | null): string {
  if (!repeating) return "Never";
  const { rule, fromTick } = repeating;
  if (rule.interval > 1) return everyWords(rule).replace("every ", "");
  if (rule.frequency !== "weekly") return often[rule.frequency];
  const [day, other, ...more] = rule.days;
  if (fromTick || !day) return "Weekly";
  if (!other) return `${weekdayNames[day]}s`;
  if (more.length === 0) return `${inShort(day)}, ${inShort(other)}`;
  return isEveryDay(rule) ? "Daily" : isWorkdays(rule) ? "Weekdays" : "Weekly";
}

/** One of the ready-made rules as a choice, such as "Every Monday" or "Monthly on the 21st". */
export function readyWords(rule: SeriesRule): string {
  if (rule.frequency === "monthly" && rule.on) return `Monthly on ${dayOfMonthWords(rule.on)}`;
  if (rule.frequency === "yearly" && rule.on) return `Yearly on ${dayOfYearWords(rule.on)}`;
  return upperFirst(scheduleWords(rule));
}

/** What comes after the date an item is on once it repeats like this: "Then Thu 24 Dec, Mon 4 Jan,
 *  Thu 7 Jan", or when it's counted from the tick, when it's back if it's ticked today. */
export function comingWords(
  item: SeriesItem | null,
  history: SeriesHistory,
  repeating: Repeating,
  { today, timeZone }: Clock,
): string {
  const before = item && currentOccurrence(item, history, today, timeZone);
  const next = {
    task: item?.task ?? false,
    ...onceRepeating(item, repeating, before, today),
  };
  const current = currentOccurrence(next, history, today, timeZone);
  const onDay = (when: WhenValue) => {
    const day = dayOf(shownIn(when, timeZone).starts);
    return `${weekdayOf(day)} ${dateWords(day, today)}`;
  };
  if (repeating.fromTick) {
    const back = current && afterTick(next, history, current.occurrence, today);
    return `Ticked today, it ${back ? `comes back on ${onDay(back.when)}` : "won’t come back"}`;
  }
  const dates = current ? occurrencesAfter(next, history, current.occurrence, 3) : [];
  if (dates.length > 0) return `Then ${dates.map(({ when }) => onDay(when)).join(", ")}`;
  return datesPassed(next, current) > 0 ? "This is the last one" : "Only this once";
}

/** Where all the dates of something went once one of them moved to `when` and the rest with it, to
 *  follow its name: "is now every Thursday, 10:00", or "is now every month, from Sat 26 Dec". */
export function movedAllWords(item: SeriesItem, when: WhenValue, clock: Clock): string {
  const repeating = repeatingOf(item);
  const words = repeating ? listedWords(repeating) : "";
  const time = timeWords(timeOf(shownIn(when, clock.timeZone).starts));
  if (/^every [A-Z]/.test(words)) return `is now ${words}${time && `, ${time}`}`;
  return `is now ${words}, from ${whenWords(when, clock)}`;
}

/** How often a rule comes, without the days it falls on, such as "every 2 weeks". */
export function everyWords({ frequency, interval }: SeriesRule): string {
  return interval > 1 ? `every ${interval} ${units[frequency]}s` : `every ${units[frequency]}`;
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

/** Words with a capital first, to stand on their own. */
export function upperFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** A day of the month as people say it, such as "21st". */
export function ordinal(day: number): string {
  const isTeen = day > 10 && day < 14;
  return `${day}${isTeen ? "th" : (["th", "st", "nd", "rd"][day % 10] ?? "th")}`;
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
export const units: Record<SeriesRule["frequency"], string> = {
  daily: "day",
  weekly: "week",
  monthly: "month",
  yearly: "year",
};

const often = { daily: "Daily", monthly: "Monthly", yearly: "Yearly" };
const places = ["", "first", "second", "third", "fourth", "fifth"];

function scheduleWords(rule: SeriesRule): string {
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

function listedWords(repeating: Repeating): string {
  const { rule, fromTick } = repeating;
  const isOnItsDate =
    rule.frequency === "yearly" ||
    (rule.frequency === "monthly" && rule.on && "day" in rule.on && rule.on.day > 0);
  return isOnItsDate && !fromTick ? everyWords(rule) : ruleWords(repeating);
}

function daysWords({ days }: { days: Weekday[] }): string {
  const [day] = days;
  if (days.length === 7) return "every day";
  return days.length === 1 && day ? weekdayNames[day] : listed(days.map(inShort));
}

function dayOfYearWords({ month, day }: { month: number; day: number }): string {
  return `${day} ${monthInShort(month)}`;
}

function fromLast(place: number, what: string): string {
  return place === 1 ? `last ${what}` : `${places[place] ?? ordinal(place)} to last ${what}`;
}

function isEveryDay(rule: SeriesRule): boolean {
  return isSameRule({ ...rule, interval: 1 }, { frequency: "daily", interval: 1 });
}

function isWorkdays(rule: { days: Weekday[] }): boolean {
  return rule.days.join() === "MO,TU,WE,TH,FR";
}

function inShort(day: Weekday): string {
  return weekdayNames[day].slice(0, 3);
}
