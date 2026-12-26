import {
  afterTick,
  currentOccurrence,
  datesPassed,
  dayOf,
  dayOfMonthWords,
  dayOfYearWords,
  everyWords,
  isEveryDay,
  isWorkdays,
  occurrencesAfter,
  onceRepeating,
  type Repeating,
  repeatingOf,
  ruleWords,
  type SeriesHistory,
  type SeriesItem,
  type SeriesRule,
  scheduleWords,
  shownIn,
  timeOf,
  type Weekday,
  type WhenValue,
  weekdayNames,
  withoutTime,
} from "@foyer/shared";
import {
  countWords,
  dateWords,
  movedWords,
  timeWords,
  weekdayOf,
  whenInSentence,
} from "./date-words";
import type { Clock } from "./view";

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
  return `is now ${words}, from ${whenInSentence(when, clock)}`;
}

/** What became of something once `when` gave all its dates the time of one of them, to follow its
 *  name: "is now every Monday, 20:00", or when that one went to another day with it, "is on Thu 24
 *  Dec, just this once, and now always at 20:00". */
export function timedAllWords(
  item: SeriesItem,
  occurrence: string,
  when: WhenValue,
  clock: Clock,
): string {
  if (dayOf(when.starts) === occurrence) return movedAllWords(item, when, clock);
  const time = timeWords(timeOf(shownIn(when, clock.timeZone).starts));
  const goes = `${movedWords(withoutTime(when), clock)}, just this once`;
  return time ? `${goes}, and now always at ${time}` : goes;
}

/** Words with a capital first, to stand on their own. */
export function upperFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const often = { daily: "Daily", monthly: "Monthly", yearly: "Yearly" };

function listedWords(repeating: Repeating): string {
  const { rule, fromTick } = repeating;
  const isOnItsDate =
    rule.frequency === "yearly" ||
    (rule.frequency === "monthly" && rule.on && "day" in rule.on && rule.on.day > 0);
  return isOnItsDate && !fromTick ? everyWords(rule) : ruleWords(repeating);
}

function inShort(day: Weekday): string {
  return weekdayNames[day].slice(0, 3);
}
