import {
  dayOf,
  daysBetween,
  lastDayOf,
  monthOf,
  shownIn,
  timeOf,
  type WhenValue,
} from "@foyer/shared";
import { dayAt } from "./clock";
import type { Clock } from "./view";

const words = {
  wholeDay: dates({ weekday: "long", day: "numeric", month: "long" }),
  weekday: dates({ weekday: "long" }),
  month: dates({ month: "long", year: "numeric" }),
  shortWeekday: dates({ weekday: "short" }),
  shortMonth: dates({ month: "short" }),
};

function dates(how: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat("en-GB", { ...how, timeZone: "UTC" });
}

/** A day in words, such as "Today" or "Sat 26 Dec", with its year when it's far from today. */
export function dayWords(day: string, today: string): string {
  const away = daysBetween(today, day);
  if (away === 0) return "Today";
  if (away === 1) return "Tomorrow";
  return `${weekdayOf(day)} ${dateWords(day, today)}`;
}

/** A day with its weekday in short, such as "Mon 21 Dec", also when it's today. */
export function weekdayAndDate(day: string): string {
  return `${weekdayOf(day)} ${shortDay(day)}`;
}

/** A day as a date alone, such as "26 Dec", with its year when it's far from today. */
export function dateWords(day: string, today: string): string {
  return `${shortDay(day)}${yearIfFar(day, today)}`;
}

/** A day as a date alone, such as "26 Dec" or "21 Mar 2027", with any year but this one. */
export function dateInYear(day: string, today: string): string {
  const [year, thisYear] = [day, today].map((each) => each.slice(0, 4));
  return `${shortDay(day)}${year === thisYear ? "" : ` ${year}`}`;
}

/** A day as a date with the whole name of its month, such as "2 December", with its year when it's
 *  far from today. */
export function fullDateWords(day: string, today: string): string {
  const [month = ""] = monthWords(day).split(" ");
  return `${dayNumber(day)} ${month}${yearIfFar(day, today)}`;
}

/** A moment that has passed, in milliseconds since 1970, in the middle of a sentence, such as
 *  "5 minutes ago", "yesterday", "on Sunday" or "on 2 December". */
export function agoWords(at: number, now: number): string {
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${countWords(minutes, "minute")} ago`;
  const [day, today] = [dayAt(at), dayAt(now)];
  const away = daysBetween(day, today);
  if (away === 0) return `${countWords(Math.floor(minutes / 60), "hour")} ago`;
  if (away === 1) return "yesterday";
  return `on ${away < 7 ? inWords(day, words.weekday) : fullDateWords(day, today)}`;
}

/** A day in the middle of a sentence, such as "today" or "Fri 1 Jan". */
export function dayInSentence(day: string, today: string): string {
  const words = dayWords(day, today);
  return isSoon(day, today) ? words.toLowerCase() : words;
}

/** A day in fewer words, such as "Today" or "26 Dec". */
export function shortDayWords(day: string, today: string): string {
  return isSoon(day, today) ? dayWords(day, today) : shortDay(day);
}

/** A day in all its words, such as "Monday 21 December". */
export function longDayWords(day: string): string {
  return inWords(day, words.wholeDay).replace(",", "");
}

/** A day that has passed in all its words, such as "Today", "Yesterday" or "Sunday 20 December". */
export function pastDayWords(day: string, today: string): string {
  const away = daysBetween(day, today);
  if (away === 0) return "Today";
  return away === 1 ? "Yesterday" : longDayWords(day);
}

/** A day in the words of its page's title, such as "Monday 21". */
export function dayTitle(day: string): string {
  return `${inWords(day, words.weekday)} ${dayNumber(day)}`;
}

/** A day in as few words as tell it from others near it, such as "Mon 21". */
export function dayInWeek(day: string): string {
  return `${weekdayOf(day)} ${dayNumber(day)}`;
}

/** A month in words, from any of its days, such as "December 2026". */
export function monthWords(day: string): string {
  return inWords(day, words.month);
}

/** The name of a month, with its year beside it when that isn't the one it is. */
export function monthName(day: string, today: string): { name: string; beside?: string } {
  const [name = "", year = ""] = monthWords(day).split(" ");
  return year === today.slice(0, 4) ? { name } : { name, beside: year };
}

/** How many there are of something, such as "1 event" or "3 events", or nothing for none. */
export function countWords(count: number, what: string): string {
  return count === 0 ? "" : `${count} ${what}${count === 1 ? "" : "s"}`;
}

/** A time of day as clocks write it, such as "9:00". */
export function timeWords(time: string): string {
  return time.replace(/^0(\d)/, "$1");
}

/** How long something lasts, in minutes, in words, such as "1 h 30 min". */
export function lengthWords(minutes: number): string {
  const [hours, rest] = [Math.floor(minutes / 60), minutes % 60];
  return [hours > 0 ? `${hours} h` : "", rest > 0 || hours === 0 ? `${rest} min` : ""]
    .filter(Boolean)
    .join(" ");
}

/** When something is, in the words of a list: "Today, 10:00", or "Sat 26 to Mon 28 Dec" over several
 *  days. With `ends`, also when it ends the same day. */
export function whenWords(when: WhenValue, clock: Clock, ends = false): string {
  const { day, last, from, until } = partsOf(when, clock);
  const at = from && `, ${from}`;
  const { today } = clock;
  if (last === day) return `${dayWords(day, today)}${at}${ends && until ? ` to ${until}` : ""}`;
  const inOneMonth = isSameMonth(day, last) && !from && !until;
  const first = inOneMonth && !isSoon(day, today) ? dayInWeek(day) : "";
  const end = `${weekdayOf(last)} ${dateWords(last, today)}`;
  return `${first || dayWords(day, today)}${at} to ${end}${until && `, ${until}`}`;
}

/** When something is, in the middle of a sentence: "today, 10:00", "Tue 29 Dec" or "tomorrow to
 *  Mon 28 Dec". */
export function whenInSentence(when: WhenValue, clock: Clock): string {
  const words = whenWords(when, clock);
  const startsSoon = isSoon(partsOf(when, clock).day, clock.today);
  return startsSoon ? words.charAt(0).toLowerCase() + words.slice(1) : words;
}

/** The days something is on, in the middle of a sentence and without its times: "today",
 *  "Tue 29 Dec" or "Sat 26 to Mon 28 Dec". */
export function daysInSentence(when: WhenValue, clock: Clock): string {
  const { day, last } = partsOf(when, clock);
  return whenInSentence({ starts: day, ends: last === day ? "" : last, timeZone: "" }, clock);
}

/** Where something went once it moved, to follow its name: "is on Sat 26 Dec, 10:00" on one day,
 *  or "is now Sat 26 to Mon 28 Dec" over several. */
export function movedWords(when: WhenValue, clock: Clock): string {
  const { day, last } = partsOf(when, clock);
  const words = whenInSentence(when, clock);
  if (last !== day) return `is now ${words}`;
  return isSoon(day, clock.today) ? `is ${words}` : `is on ${words}`;
}

/** When something ends once that changed, to follow its name: "ends at 17:30", or when it was on
 *  several days, "is now Sat 26 to Mon 28 Dec" or "is now only on Sat 26 Dec". */
export function endWords(when: WhenValue, clock: Clock, wasOnDays = false): string {
  const words = movedWords(when, clock);
  if (wasOnDays) return words.startsWith("is now") ? words : words.replace("is", "is now only");
  return `ends at ${timeWords(timeOf(shownIn(when, clock.timeZone).ends))}`;
}

/** Which day of something that lasts several it is, such as "Day 2 of 5", with when it starts on the
 *  first and when it ends on the last. */
export function dayOfWords(when: WhenValue, day: string, clock: Clock): string {
  const shown = shownIn(when, clock.timeZone);
  const [first, last] = [dayOf(shown.starts), lastDayOf(shown)];
  const [from, until] = [timeOf(shown.starts), timeOf(shown.ends)].map(timeWords);
  const at =
    day === first && from ? `, from ${from}` : day === last && until ? `, until ${until}` : "";
  return `Day ${daysBetween(first, day) + 1} of ${daysBetween(first, last) + 1}${at}`;
}

/** When something is, in as few words as a tool has room for, such as "26 Dec, 10:00". */
export function shortWhenWords(when: WhenValue, clock: Clock): string {
  const { day, last, from } = partsOf(when, clock);
  if (last !== day) {
    return `${isSameMonth(day, last) ? dayNumber(day) : shortDay(day)} to ${shortDay(last)}`;
  }
  return from ? `${shortDayWords(day, clock.today)}, ${from}` : dayWords(day, clock.today);
}

/** Whether something for a day before today is late. */
export function isLate(when: WhenValue, { today, timeZone }: Clock): boolean {
  return lastDayOf(shownIn(when, timeZone)) < today;
}

const farAway = 330;

function partsOf(when: WhenValue, { timeZone }: Clock) {
  const { starts, ends } = shownIn(when, timeZone);
  const day = dayOf(starts);
  const [from, until] = [timeOf(starts), timeOf(ends)];
  const end = ends === "" ? day : dayOf(ends);
  const endsThatNight = until !== "" && daysBetween(day, end) === 1 && until <= from;
  return {
    day,
    last: endsThatNight ? day : end,
    from: timeWords(from),
    until: timeWords(until),
  };
}

function isSoon(day: string, today: string): boolean {
  const away = daysBetween(today, day);
  return away === 0 || away === 1;
}

function isSameMonth(one: string, other: string): boolean {
  return monthOf(one) === monthOf(other);
}

function yearIfFar(day: string, today: string): string {
  return Math.abs(daysBetween(today, day)) > farAway ? ` ${day.slice(0, 4)}` : "";
}

function dayNumber(day: string): string {
  return String(Number(day.slice(8)));
}

/** The weekday of a day in short, such as "Mon". */
export function weekdayOf(day: string): string {
  return inWords(day, words.shortWeekday);
}

function shortDay(day: string): string {
  return `${dayNumber(day)} ${inWords(day, words.shortMonth).slice(0, 3)}`;
}

function inWords(day: string, format: Intl.DateTimeFormat): string {
  return format.format(new Date(`${day}T00:00Z`));
}
