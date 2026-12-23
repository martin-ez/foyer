import {
  dayOf,
  daysBetween,
  lastDayOf,
  monthOf,
  parseRepeat,
  type SeriesRule,
  shownIn,
  timeOf,
  type WhenValue,
} from "@foyer/shared/documents";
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
  return `${weekdayOf(day)} ${shortDay(day)}${yearIfFar(day, today)}`;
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
  const end = `${weekdayOf(last)} ${shortDay(last)}${yearIfFar(last, today)}`;
  return `${first || dayWords(day, today)}${at} to ${end}${until && `, ${until}`}`;
}

/** Where something went once it moved, to follow its name: "is on Sat 26 Dec, 10:00" on one day,
 *  or "is now Sat 26 to Mon 28 Dec" over several. */
export function movedWords(when: WhenValue, clock: Clock): string {
  const { day, last } = partsOf(when, clock);
  const words = whenWords(when, clock);
  if (last !== day) return `is now ${words}`;
  return isSoon(day, clock.today)
    ? `is ${words.charAt(0).toLowerCase()}${words.slice(1)}`
    : `is on ${words}`;
}

/** When something ends once that changed, to follow its name: "ends at 17:30", or when it was on
 *  several days, "is now Sat 26 to Mon 28 Dec" or "is now only on Sat 26 Dec". */
export function endWords(when: WhenValue, clock: Clock, wasOnDays = false): string {
  const words = movedWords(when, clock);
  if (wasOnDays) return words.startsWith("is now") ? words : words.replace("is", "is now only");
  return `ends at ${timeWords(timeOf(shownIn(when, clock.timeZone).ends))}`;
}

/** Where all the dates of something went once one of them moved to `when` and the rest with it, to
 *  follow its name: "is now every Thursday, 10:00", or "is now every month, from Sat 26 Dec". */
export function movedAllWords(when: WhenValue, repeat: string, clock: Clock): string {
  const { from } = partsOf(when, clock);
  const often = repeatWords(repeat);
  if (/^every [A-Z]/.test(often)) return `is now ${often}${from && `, ${from}`}`;
  return `is now ${often}, from ${whenWords(when, clock)}`;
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

/** How something repeats, in the words of a list, such as "every Monday" or "every 2 weeks". */
export function repeatWords(repeat: string): string {
  const rule = repeat === "" ? null : parseRepeat(repeat);
  if (!rule) return "";
  if (rule.interval > 1) return `every ${rule.interval} ${units[rule.frequency]}s`;
  if (rule.frequency !== "weekly") return `every ${units[rule.frequency]}`;
  const days = rule.days.map((day) => weekdayNames[day]);
  return `every ${listed(days)}`;
}

/** How something repeats, in a word, such as "Mondays" or "Monthly". */
export function repeatWord(repeat: string): string {
  const rule = repeat === "" ? null : parseRepeat(repeat);
  if (!rule) return "Never";
  const words = repeatWords(repeat).replace("every ", "");
  if (rule.interval > 1) return words.charAt(0).toUpperCase() + words.slice(1);
  if (rule.frequency !== "weekly") return often[rule.frequency];
  return rule.days.length === 1 ? `${words}s` : "Weekly";
}

/** Whether something for a day before today is late. */
export function isLate(when: WhenValue, { today, timeZone }: Clock): boolean {
  return lastDayOf(shownIn(when, timeZone)) < today;
}

const units: Record<SeriesRule["frequency"], string> = {
  daily: "day",
  weekly: "week",
  monthly: "month",
  yearly: "year",
};
const often = { daily: "Daily", monthly: "Monthly", yearly: "Yearly" };
const weekdayNames = {
  MO: "Monday",
  TU: "Tuesday",
  WE: "Wednesday",
  TH: "Thursday",
  FR: "Friday",
  SA: "Saturday",
  SU: "Sunday",
};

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

function listed(words: string[]): string {
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

function inWords(day: string, format: Intl.DateTimeFormat): string {
  return format.format(new Date(`${day}T00:00Z`));
}
