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

/** A day in words, such as "Today" or "Sat 26 Dec", with its year when it's far from today. */
export function dayWords(day: string, today: string): string {
  const away = daysBetween(today, day);
  if (away === 0) return "Today";
  if (away === 1) return "Tomorrow";
  return `${weekdayOf(day)} ${shortDay(day)}${yearIfFar(day, today)}`;
}

/** A day in fewer words, such as "Today" or "26 Dec". */
export function shortDayWords(day: string, today: string): string {
  return isSoon(day, today) ? dayWords(day, today) : shortDay(day);
}

/** A day in all its words, such as "Monday 21 December". */
export function longDayWords(day: string): string {
  return formatted(day, { weekday: "long", day: "numeric", month: "long" }).replace(",", "");
}

/** A month in words, from any of its days, such as "December 2026". */
export function monthWords(day: string): string {
  return formatted(day, { month: "long", year: "numeric" });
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
  const first = inOneMonth && !isSoon(day, today) ? `${weekdayOf(day)} ${dayNumber(day)}` : "";
  const end = `${weekdayOf(last)} ${shortDay(last)}${yearIfFar(last, today)}`;
  return `${first || dayWords(day, today)}${at} to ${end}${until && `, ${until}`}`;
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

function weekdayOf(day: string): string {
  return formatted(day, { weekday: "short" });
}

function shortDay(day: string): string {
  return `${dayNumber(day)} ${formatted(day, { month: "short" }).slice(0, 3)}`;
}

function listed(words: string[]): string {
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

function formatted(day: string, how: Intl.DateTimeFormatOptions): string {
  return new Date(`${day}T00:00Z`).toLocaleDateString("en-GB", { ...how, timeZone: "UTC" });
}
