import { addDays, addMonths, daysBetween, daysIn, isIsoDate, monthOf } from "../dates";
import {
  datesBefore,
  formatRepeat as formatRule,
  occurrenceAfter,
  parseRepeat as parseRule,
  type RepeatRule,
  type SeriesRule,
  type Weekday,
  weekdayOn,
  weekdays,
} from "../repeat";
import { isTimeOfDay, minutesIntoDay, minutesOf } from "../time";
import { timeOf, type WhenValue } from "./item";

/** The most dates a rule can count. */
export const repeatCountLimit = 999;

/** A rule from an iCalendar RRULE such as "FREQ=WEEKLY;BYDAY=TU;UNTIL=20261231", or null when Foyer
 *  can't repeat by it. The last day in `UNTIL` is a date alone. */
export function parseRepeat(text: string): SeriesRule | null {
  const parts = partsOf(text);
  if (!parts) return null;
  const take = (name: string) => {
    const value = parts.get(name);
    parts.delete(name);
    return value;
  };
  const [count, until, weekStart] = [take("COUNT"), take("UNTIL"), take("WKST")];
  if (count !== undefined && (until !== undefined || !isCount(count))) return null;
  const last = until === undefined ? undefined : dashed(until);
  if (last !== undefined && (last === until || !isIsoDate(last))) return null;
  if (weekStart !== undefined && !isWeekday(weekStart)) return null;

  const orLastDay = takeLastDay(parts);
  if (!orLastDay && parts.has("BYSETPOS")) takeWeekdayPlace(parts);
  const rule = parseRule([...parts].map((part) => part.join("=")).join(";"));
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
  const { orLastDay, weekStart, until, count } = rule;
  let text = formatRule(rule);
  if (orLastDay) {
    text = text.replace(/BYMONTHDAY=(\d+)$/, (_, day) => `${daysUpTo(Number(day))};BYSETPOS=-1`);
  }
  if (count !== undefined) text += `;COUNT=${count}`;
  if (until !== undefined) text += `;UNTIL=${until.replaceAll("-", "")}`;
  if (weekStart !== undefined) text += `;WKST=${weekStart}`;
  return text;
}

/** The rule Foyer makes for something that repeats this often from a date: on its weekday, its day
 *  of the month, or its day of the year, or on the month's last day when it's too short. */
export function repeatOn(
  frequency: RepeatRule["frequency"],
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

function laterInWeek(rule: SeriesRule & { frequency: "weekly" }, days: number): SeriesRule {
  const later = (day: Weekday) =>
    weekdays[(((weekdays.indexOf(day) + days) % 7) + 7) % 7] as Weekday;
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
      const inOrder = (each: number) => (each > 0 ? each : 32 + each);
      const days = [other, day].sort((a, b) => inOrder(a) - inOrder(b)) as [number, number];
      return { on: { days } };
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

function lastDayBefore(end: string, { starts, timeZone }: WhenValue): string {
  const day = dashed(end.slice(0, 8));
  const time = `${end.slice(9, 11)}:${end.slice(11, 13)}`;
  if (!isIsoDate(day) || !isTimeOfDay(time)) return "";
  const minutes = end.endsWith("Z")
    ? minutesIntoDay(Date.parse(`${day}T${time}Z`), day, timeZone || "UTC")
    : minutesOf(time);
  return addDays(day, Math.floor((minutes - minutesOf(timeOf(starts) || "00:00")) / 1440));
}

function partsOf(text: string): Map<string, string> | null {
  const parts = new Map<string, string>();
  for (const part of text.toUpperCase().split(";")) {
    const [name, value, ...rest] = part.split("=");
    if (!name || value === undefined || rest.length > 0 || parts.has(name)) return null;
    parts.set(name, value);
  }
  return parts;
}

function isCount(text: string): boolean {
  return /^[1-9]\d*$/.test(text) && Number(text) <= repeatCountLimit;
}

function isWeekday(text: string): text is Weekday {
  return (weekdays as readonly string[]).includes(text);
}

function dashed(day: string): string {
  return day.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");
}

function daysUpTo(day: number): string {
  const days = [28, 29, 30, 31].filter((each) => each <= day);
  return `BYMONTHDAY=${days.join(",")}`;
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
