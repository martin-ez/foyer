import { addDays, addMonths, daysBetween, daysIn, isIsoDate, monthOf } from "./dates";
import { timeOf, type WhenValue } from "./item";
import { isTimeOfDay, minutesIntoDay, minutesOf } from "./time";

/** A day of the week, as iCalendar names it. */
export type Weekday = "MO" | "TU" | "WE" | "TH" | "FR" | "SA" | "SU";

/** The days of the week from Monday, the day weeks start on. */
export const weekdays: readonly Weekday[] = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];

/** Which day of the month a monthly rule falls on: a day of the month, counted from its end when
 *  negative; two days, in the order they fall in a month of 31 days; or a weekday's place in the
 *  month, such as the second Tuesday, or the last Friday when `nth` is -1. */
export type MonthlyOn =
  | { day: number }
  | { days: readonly [number, number] }
  | { weekday: Weekday; nth: number };

/** A repeat rule Foyer understands, every `interval` days, weeks, months or years. A part left
 *  out comes from the date the rule starts from, as in iCalendar: a weekly rule with no days
 *  repeats on that date's weekday. */
export type SeriesRule = (
  | { frequency: "daily"; interval: number }
  | { frequency: "weekly"; interval: number; days: Weekday[] }
  | { frequency: "monthly"; interval: number; on: MonthlyOn | null }
  | { frequency: "yearly"; interval: number; on: { month: number; day: number } | null }
) & {
  /** A month without the rule's day, such as the 31st, has it on its last day, and isn't skipped. */
  orLastDay?: boolean;
  /** The day weeks start on, which decides the weeks that "every 2 weeks" counts. Monday if unset. */
  weekStart?: Weekday;
  /** The last day it can fall on, as an ISO 8601 date. */
  until?: string;
  /** How many dates it falls on, from the one it starts on. */
  count?: number;
};

/** Where a repeating task's next date comes from: its rule's own dates, or the day it's ticked. */
export type RepeatFrom = "schedule" | "completion";

/** The most dates a rule can count. */
export const repeatCountLimit = 999;

/** A rule from an iCalendar RRULE such as "FREQ=WEEKLY;BYDAY=TU;UNTIL=20261231", or null when Foyer
 *  can't repeat by it: one with a part Foyer doesn't take, such as BYHOUR, or a day that never
 *  comes. The last day in `UNTIL` is a date alone. */
export function parseRepeat(text: string): SeriesRule | null {
  const parts = partsOfRule(text);
  if (!parts) return null;
  const [count, until, weekStart] = ["COUNT", "UNTIL", "WKST"].map((name) => take(parts, name));
  if (count !== undefined && (until !== undefined || !isCount(count))) return null;
  const last = until === undefined ? undefined : dashed(until);
  if (last !== undefined && (last === until || !isIsoDate(last))) return null;
  if (weekStart !== undefined && !isWeekday(weekStart)) return null;

  const orLastDay = takeLastDay(parts);
  if (!orLastDay && parts.has("BYSETPOS")) takeWeekdayPlace(parts);
  const rule = endlessRule(parts);
  if (!rule) return null;
  const countsWeeks = rule.frequency === "weekly" && rule.interval > 1;
  return {
    ...rule,
    ...(orLastDay ? { orLastDay } : {}),
    ...(countsWeeks && weekStart !== undefined && weekStart !== "MO" ? { weekStart } : {}),
    ...(last === undefined ? {} : { until: last }),
    ...(count === undefined ? {} : { count: Number(count) }),
  };
}

/** A rule as an iCalendar RRULE. The same rule is always written the same way, and one that uses a
 *  shorter month's last day names the days it can fall on, as in "BYMONTHDAY=28,29,30;BYSETPOS=-1". */
export function formatRepeat(rule: SeriesRule): string {
  const { interval, orLastDay = false, weekStart, until, count } = rule;
  const parts = [`FREQ=${rule.frequency.toUpperCase()}`];
  if (interval !== 1) parts.push(`INTERVAL=${interval}`);
  switch (rule.frequency) {
    case "daily":
      break;
    case "weekly":
      if (rule.days.length > 0) {
        parts.push(`BYDAY=${weekdays.filter((day) => rule.days.includes(day)).join(",")}`);
      }
      break;
    case "monthly":
      if (rule.on && "day" in rule.on) parts.push(onDayOfMonth(rule.on.day, orLastDay));
      else if (rule.on && "days" in rule.on) {
        parts.push(`BYMONTHDAY=${[...rule.on.days].sort(byPlaceInLongMonth).join(",")}`);
      } else if (rule.on) parts.push(`BYDAY=${rule.on.nth}${rule.on.weekday}`);
      break;
    case "yearly":
      if (rule.on) parts.push(`BYMONTH=${rule.on.month}`, onDayOfMonth(rule.on.day, orLastDay));
      break;
  }
  if (count !== undefined) parts.push(`COUNT=${count}`);
  if (until !== undefined) parts.push(`UNTIL=${until.replaceAll("-", "")}`);
  if (weekStart !== undefined) parts.push(`WKST=${weekStart}`);
  return parts.join(";");
}

/** A rule as Google Calendar writes it, such as "RRULE:FREQ=DAILY;UNTIL=20261231T225959Z", as Foyer
 *  stores it for something first on `when`, or null when Foyer can't repeat by it. */
export function repeatFromGoogle(text: string, when: WhenValue): string | null {
  const plain = text.toUpperCase().replace(/^RRULE:/, "");
  const dated = plain.replace(/(UNTIL=)(\d{8}T\d{6}Z?)/, (_, name, end) => {
    return name + lastDayBefore(end, when).replaceAll("-", "");
  });
  const rule = parseRepeat(dated);
  return rule && formatRepeat(rule);
}

/** The rule Foyer makes for something that repeats this often from a date: on its weekday, its day
 *  of the month, or its day of the year, or on the month's last day when it's too short. */
export function repeatOn(
  frequency: SeriesRule["frequency"],
  date: string,
  interval = 1,
): SeriesRule {
  const [, month = 1, day = 1] = date.split("-").map(Number);
  switch (frequency) {
    case "daily":
      return { frequency, interval };
    case "weekly":
      return { frequency, interval, days: [weekdayOn(date)] };
    case "monthly":
      return { frequency, interval, on: { day }, ...(day > 28 ? { orLastDay: true } : {}) };
    case "yearly": {
      const leapDay = month === 2 && day === 29;
      return { frequency, interval, on: { month, day }, ...(leapDay ? { orLastDay: true } : {}) };
    }
  }
}

/** The weekday a day falls on, from the day as an ISO 8601 date such as "2026-11-17". */
export function weekdayOn(date: string): Weekday {
  return weekdays[weekdayIndex(epochDayOf(date))] as Weekday;
}

/** The first date on or after `from` that a rule starting there falls on, as an ISO 8601 date, or
 *  null if it never falls on a day. */
export function firstOccurrence(rule: SeriesRule, from: string): string | null {
  return occurrenceAfter(rule, from, addDays(from, -1));
}

/** Every date something that repeats is on, in order, from `from` on: always the day it starts, then
 *  its rule's dates up to the rule's end. A rule without an end never stops giving dates. */
export function* datesOf(rule: SeriesRule, start: string, from = start): Generator<string> {
  const { until, count } = rule;
  let left = count ?? Number.POSITIVE_INFINITY;
  let date: string | null = start;
  if (count === undefined && from > start) date = occurrenceAfter(rule, start, addDays(from, -1));
  while (date !== null && left > 0) {
    if (until !== undefined && date > until && date !== start) return;
    if (date >= from) yield date;
    left -= 1;
    date = occurrenceAfter(rule, start, date);
  }
}

/** How many dates something that repeats is on before a day. */
export function datesBefore(rule: SeriesRule, start: string, day: string): number {
  let dates = 0;
  for (const date of datesOf(rule, start)) {
    if (date >= day) break;
    dates += 1;
  }
  return dates;
}

/** The first date after `after` that a rule starting from `start` falls on, or null if it never
 *  does, whether or not the rule has ended by then. Only dates on or after `start` count, and the
 *  interval counts from it: every 2 weeks means `start`'s week, then every other week. */
export function occurrenceAfter(rule: SeriesRule, start: string, after: string): string | null {
  const first = Math.max(epochDayOf(start), epochDayOf(after) + 1);
  const { interval, orLastDay = false } = rule;
  if (rule.frequency === "daily") {
    const anchor = epochDayOf(start);
    return dateOf(anchor + Math.ceil((first - anchor) / interval) * interval);
  }
  if (rule.frequency === "weekly") {
    const weekStart = weekdays.indexOf(rule.weekStart ?? "MO");
    const offsets = (rule.days.length > 0 ? rule.days : [weekdayOn(start)]).map((day) =>
      modulo(weekdays.indexOf(day) - weekStart, 7),
    );
    const anchorWeek = weekOf(epochDayOf(start), weekStart);
    const weeksToFirst = (weekOf(first, weekStart) - anchorWeek) / 7;
    for (let week = Math.floor(weeksToFirst / interval) * interval; ; week += interval) {
      const day = offsets
        .map((offset) => anchorWeek + week * 7 + offset)
        .sort((a, b) => a - b)
        .find((each) => each >= first);
      if (day !== undefined) return dateOf(day);
    }
  }

  const [startYear, startMonth, startDay] = partsOf(start);
  const [firstYear, firstMonth] = partsOf(dateOf(first));
  const monthly = rule.frequency === "monthly";
  const unitsToFirst = monthly
    ? (firstYear - startYear) * 12 + firstMonth - startMonth
    : firstYear - startYear;
  const searchLimit = 1000;
  for (let unit = Math.max(0, Math.floor(unitsToFirst / interval)) * interval, tries = 0; ; ) {
    if (tries++ > searchLimit) return null;
    const days = monthly
      ? monthlyDays(rule.on, startYear, startMonth + unit, startDay, orLastDay)
      : [yearlyDay(rule.on, startYear + unit, startMonth, startDay, orLastDay)];
    const day = days.find((each) => each !== null && each >= first);
    if (day !== undefined && day !== null) return dateOf(day);
    unit += interval;
  }
}

/** A repeating task's next date once ticked, or null if its rule never falls on a day: on its
 *  schedule, the rule's first date after both the occurrence and `today`, skipping missed ones;
 *  from completion, its first date after `today` as if it began then, never the occurrence. */
export function nextDate(
  rule: SeriesRule,
  from: RepeatFrom,
  occurrence: string,
  today: string,
): string | null {
  if (from === "schedule") {
    return occurrenceAfter(rule, occurrence, today > occurrence ? today : occurrence);
  }
  const next = occurrenceAfter(rule, today, today);
  return next === occurrence ? occurrenceAfter(rule, today, occurrence) : next;
}

/** A rule with so many dates fewer to come, when it counts them. */
export function withoutDates(rule: SeriesRule, dates: number): SeriesRule {
  return rule.count === undefined ? rule : { ...rule, count: rule.count - dates };
}

/** A rule and the date it starts on, once every date it falls on moves as `from`, one of them, moves
 *  to `to`: Tuesdays become Wednesdays, and the 21st of each month the 23rd. */
export function moveDates(
  rule: SeriesRule,
  start: string,
  from: string,
  to: string,
): { rule: SeriesRule; start: string } {
  if (from === to) return { rule, start };
  const days = daysBetween(from, to);
  if (rule.frequency === "daily") return { rule, start: addDays(start, days) };
  if (rule.frequency === "weekly") {
    return { rule: laterInWeek(rule, days), start: addDays(start, days) };
  }
  const moved = { ...rule, ...fallingOn(rule, from, to) } as SeriesRule;
  return { rule: moved, start: datesBack(moved, to, datesBefore(rule, start, from)) };
}

/** The date a rule falls on this many dates before `date`, one of its own. */
export function datesBack(rule: SeriesRule, date: string, count: number): string {
  const earliest = turnsBack(rule, date, count + 1);
  const dates: string[] = [];
  for (let each: string | null = addDays(earliest, -1); each !== null && each < date; ) {
    each = occurrenceAfter(rule, earliest, each);
    if (each !== null) dates.push(each);
  }
  return dates.at(-1 - count) ?? date;
}

function endlessRule(parts: Map<string, string>): SeriesRule | null {
  const frequency = take(parts, "FREQ");
  const intervalText = take(parts, "INTERVAL") ?? "1";
  const interval = /^\d{1,3}$/.test(intervalText) ? Number(intervalText) : 0;
  if (interval < 1) return null;
  const byDay = take(parts, "BYDAY");
  const byMonthDay = take(parts, "BYMONTHDAY");
  const byMonth = take(parts, "BYMONTH");
  if (parts.size > 0) return null;

  switch (frequency) {
    case "DAILY":
      if ([byDay, byMonthDay, byMonth].some((part) => part !== undefined)) return null;
      return { frequency: "daily", interval };
    case "WEEKLY": {
      if (byMonthDay !== undefined || byMonth !== undefined) return null;
      if (byDay === undefined) return { frequency: "weekly", interval, days: [] };
      const days = byDay.split(",");
      if (!days.every(isWeekday) || new Set(days).size !== days.length) return null;
      return { frequency: "weekly", interval, days: weekdays.filter((day) => days.includes(day)) };
    }
    case "MONTHLY": {
      if (byMonth !== undefined || (byDay !== undefined && byMonthDay !== undefined)) return null;
      if (byMonthDay !== undefined) {
        const days = byMonthDay.split(",").map(wholeNumber);
        if (!days.every((day) => day !== null && day !== 0 && Math.abs(day) <= 31)) return null;
        const [first, second, ...rest] = (days as number[]).sort(byPlaceInLongMonth);
        if (first === undefined || rest.length > 0) return null;
        if (second === undefined) return { frequency: "monthly", interval, on: { day: first } };
        if (placeInLongMonth(first) === placeInLongMonth(second)) return null;
        return { frequency: "monthly", interval, on: { days: [first, second] } };
      }
      if (byDay !== undefined) {
        const match = /^([+-]?[1-5])(MO|TU|WE|TH|FR|SA|SU)$/.exec(byDay);
        if (!match) return null;
        const on = { weekday: match[2] as Weekday, nth: Number(match[1]) };
        return { frequency: "monthly", interval, on };
      }
      return { frequency: "monthly", interval, on: null };
    }
    case "YEARLY": {
      if (byDay !== undefined || (byMonth === undefined) !== (byMonthDay === undefined))
        return null;
      if (byMonth === undefined || byMonthDay === undefined) {
        return { frequency: "yearly", interval, on: null };
      }
      const month = wholeNumber(byMonth);
      const day = wholeNumber(byMonthDay);
      const leapYear = 2028;
      if (month === null || month < 1 || month > 12) return null;
      if (day === null || day < 1 || day > daysInMonth(leapYear, month)) return null;
      return { frequency: "yearly", interval, on: { month, day } };
    }
    default:
      return null;
  }
}

function partsOfRule(text: string): Map<string, string> | null {
  const parts = new Map<string, string>();
  for (const part of text.toUpperCase().split(";")) {
    const [name, value, ...rest] = part.split("=");
    if (!name || value === undefined || rest.length > 0 || parts.has(name)) return null;
    parts.set(name, value);
  }
  return parts;
}

function take(parts: Map<string, string>, name: string): string | undefined {
  const value = parts.get(name);
  parts.delete(name);
  return value;
}

function takeLastDay(parts: Map<string, string>): boolean {
  const day = Number(parts.get("BYMONTHDAY")?.split(",").at(-1));
  const named = day > 28 && `BYMONTHDAY=${parts.get("BYMONTHDAY")}` === daysUpTo(day);
  if (!named || parts.get("BYSETPOS") !== "-1") return false;
  parts.delete("BYSETPOS");
  parts.set("BYMONTHDAY", String(day));
  return true;
}

function takeWeekdayPlace(parts: Map<string, string>): void {
  const [place, day] = [parts.get("BYSETPOS") ?? "", parts.get("BYDAY") ?? ""];
  if (parts.get("FREQ") !== "MONTHLY" || !isWeekday(day)) return;
  parts.delete("BYSETPOS");
  parts.set("BYDAY", `${place}${day}`);
}

function isCount(text: string): boolean {
  return /^[1-9]\d*$/.test(text) && Number(text) <= repeatCountLimit;
}

function isWeekday(value: string): value is Weekday {
  return (weekdays as readonly string[]).includes(value);
}

function wholeNumber(text: string): number | null {
  return /^[+-]?\d{1,2}$/.test(text) ? Number(text) : null;
}

function placeInLongMonth(day: number): number {
  return day > 0 ? day : 32 + day;
}

function byPlaceInLongMonth(one: number, other: number): number {
  return placeInLongMonth(one) - placeInLongMonth(other);
}

function onDayOfMonth(day: number, orLastDay: boolean): string {
  return orLastDay && day > 0 ? `${daysUpTo(day)};BYSETPOS=-1` : `BYMONTHDAY=${day}`;
}

function daysUpTo(day: number): string {
  const days = [28, 29, 30, 31].filter((each) => each <= day);
  return `BYMONTHDAY=${days.join(",")}`;
}

function dashed(day: string): string {
  return day.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");
}

function lastDayBefore(end: string, { starts, timeZone }: WhenValue): string {
  const day = dashed(end.slice(0, 8));
  const time = `${end.slice(9, 11)}:${end.slice(11, 13)}`;
  if (!isIsoDate(day) || !isTimeOfDay(time)) return "";
  const minutes = end.endsWith("Z")
    ? minutesIntoDay(Date.parse(`${day}T${time}Z`), day, timeZone || "UTC")
    : minutesOf(time);
  return addDays(day, Math.floor((minutes - minutesOf(timeOf(starts) || "00:00")) / 1440));
}

function laterInWeek(rule: SeriesRule & { frequency: "weekly" }, days: number): SeriesRule {
  const later = (day: Weekday) => weekdays[modulo(weekdays.indexOf(day) + days, 7)] as Weekday;
  const moved = rule.days.map(later);
  const { weekStart = "MO", ...rest } = rule;
  const start = rule.interval > 1 && moved.length > 1 ? later(weekStart) : weekStart;
  return {
    ...rest,
    days: weekdays.filter((day) => moved.includes(day)),
    ...(start === "MO" ? {} : { weekStart: start }),
  };
}

function fallingOn(
  { on, frequency }: SeriesRule & { frequency: "monthly" | "yearly" },
  from: string,
  to: string,
) {
  const day = Number(to.slice(8));
  if (on && "weekday" in on) {
    const last = day + 7 > daysIn(monthOf(to)) && (on.nth === -1 || day > 28);
    return { on: { weekday: weekdayOn(to), nth: last ? -1 : Math.ceil(day / 7) } };
  }
  if (on && "days" in on) {
    const was = Number(from.slice(8));
    const other = on.days.find((each) => each !== was && each !== was - daysIn(monthOf(from)) - 1);
    if (other !== undefined && other !== day) {
      return { on: { days: [other, day].sort(byPlaceInLongMonth) as [number, number] } };
    }
  }
  const { frequency: _, interval, orLastDay, ...made } = repeatOn(frequency, to);
  return { ...made, orLastDay };
}

function turnsBack(rule: SeriesRule, date: string, turns: number): string {
  const back = -rule.interval * turns;
  if (rule.frequency === "daily") return addDays(date, back);
  if (rule.frequency === "weekly") return addDays(date, 7 * back);
  const from = rule.on ? `${monthOf(date)}-01` : date;
  return addMonths(from, rule.frequency === "yearly" ? 12 * back : back);
}

function monthlyDays(
  on: MonthlyOn | null,
  year: number,
  monthFromYear: number,
  startDay: number,
  orLastDay: boolean,
): (number | null)[] {
  if (on === null || !("days" in on)) {
    return [monthlyDay(on, year, monthFromYear, startDay, orLastDay)];
  }
  return on.days
    .map((day) => monthlyDay({ day }, year, monthFromYear, startDay, orLastDay))
    .sort((a, b) => (a ?? 0) - (b ?? 0));
}

function monthlyDay(
  on: Exclude<MonthlyOn, { days: readonly [number, number] }> | null,
  year: number,
  monthFromYear: number,
  startDay: number,
  orLastDay: boolean,
): number | null {
  const y = year + Math.floor((monthFromYear - 1) / 12);
  const m = modulo(monthFromYear - 1, 12) + 1;
  const length = daysInMonth(y, m);
  if (on === null || "day" in on) {
    const wanted = on === null ? startDay : on.day;
    if (orLastDay && wanted > length) return epochDay(y, m, length);
    const day = wanted > 0 ? wanted : length + wanted + 1;
    return day >= 1 && day <= length ? epochDay(y, m, day) : null;
  }
  const firstOfMonth = epochDay(y, m, 1);
  const offset = weekdays.indexOf(on.weekday);
  const firstWeekday = firstOfMonth + modulo(offset - weekdayIndex(firstOfMonth), 7);
  const lastOfMonth = firstOfMonth + length - 1;
  const lastWeekday = lastOfMonth - modulo(weekdayIndex(lastOfMonth) - offset, 7);
  const day = on.nth > 0 ? firstWeekday + (on.nth - 1) * 7 : lastWeekday + (on.nth + 1) * 7;
  return day >= firstOfMonth && day <= lastOfMonth ? day : null;
}

function yearlyDay(
  on: { month: number; day: number } | null,
  year: number,
  startMonth: number,
  startDay: number,
  orLastDay: boolean,
): number | null {
  const month = on?.month ?? startMonth;
  const day = on?.day ?? startDay;
  const length = daysInMonth(year, month);
  if (day > length) return orLastDay ? epochDay(year, month, length) : null;
  return epochDay(year, month, day);
}

function weekOf(day: number, weekStart: number): number {
  return day - modulo(weekdayIndex(day) - weekStart, 7);
}

function weekdayIndex(epochDay: number): number {
  return modulo(epochDay + weekdays.indexOf("TH"), 7);
}

function modulo(value: number, by: number): number {
  return ((value % by) + by) % by;
}

function daysInMonth(year: number, month: number): number {
  return epochDay(year, month + 1, 1) - epochDay(year, month, 1);
}

function epochDay(year: number, month: number, day: number): number {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return Math.round(date.getTime() / 86_400_000);
}

function epochDayOf(date: string): number {
  return epochDay(...partsOf(date));
}

function partsOf(date: string): [number, number, number] {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  return [year, month, day];
}

function dateOf(day: number): string {
  const date = new Date(day * 86_400_000);
  const pad = (value: number, length: number) => String(value).padStart(length, "0");
  return `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1, 2)}-${pad(date.getUTCDate(), 2)}`;
}
