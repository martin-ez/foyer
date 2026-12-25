import { daysIn, monthOf } from "./dates";
import { type Item, RepeatFrom } from "./gen/foyer/documents/v1/item_pb";
import { dayOf, movedTo, type WhenValue } from "./item";
import { formatRepeat, parseRepeat, repeatOn, withoutDates } from "./item-repeat";
import {
  datesBefore,
  firstOccurrence,
  type RepeatRule,
  type SeriesRule,
  type Weekday,
  weekdayOn,
  weekdays,
} from "./repeat";
import { type OccurrenceValue, repeatsFromTick, type SeriesItem } from "./series";

/** How something repeats: its rule, and whether its next date is counted from the day it's ticked. */
export type Repeating = { rule: SeriesRule; fromTick: boolean };

/** When something that repeats ends: on a last day, after so many dates, or never without either. */
export type RepeatEnd = Pick<SeriesRule, "until" | "count">;

/** How an item repeats, or null when it doesn't. A rule that leaves out the days it falls on takes
 *  them from the item's first date, unless it's counted from the tick, which gives them each time. */
export function repeatingOf(item: SeriesItem): Repeating | null {
  const rule = item.repeat === "" ? null : parseRepeat(item.repeat);
  if (!rule) return null;
  const fromTick = repeatsFromTick(item);
  return { rule: fromTick || !item.when ? rule : withItsDays(rule, item.when), fromTick };
}

/** Whether an item can repeat. One date of something that repeats, made an item of its own, can't. */
export function canRepeat({ seriesId }: Pick<Item, "seriesId">): boolean {
  return seriesId === "";
}

/** The rules people are offered ready-made for something on a date: every day, every weekday, and
 *  every week, month and year on that date's day. */
export function readyRules(date: string): SeriesRule[] {
  return [
    repeatOn("daily", date),
    { frequency: "weekly", interval: 1, days: weekdays.slice(0, 5) },
    repeatOn("weekly", date),
    repeatOn("monthly", date),
    repeatOn("yearly", date),
  ];
}

/** Whether two rules give the same dates and end alike. Every day of the week is every day. */
export function isSameRule(one: SeriesRule, other: SeriesRule): boolean {
  return formatRepeat(everyDay(one)) === formatRepeat(everyDay(other));
}

/** The same, counting days, weeks, months or years instead, on the day that `date` is. */
export function countedIn(
  { rule, fromTick }: Repeating,
  frequency: RepeatRule["frequency"],
  date: string,
): Repeating {
  if (rule.frequency === frequency) return { rule, fromTick };
  const counted = fromTick
    ? countingFromTick(frequency, rule.interval)
    : repeatOn(frequency, date, rule.interval);
  return { rule: endingBy(counted, rule), fromTick };
}

/** The same, counted from the day it's ticked, which leaves no days to choose, or from its dates
 *  again, on the day that `date` is. */
export function countedFrom({ rule }: Repeating, fromTick: boolean, date: string): Repeating {
  const { frequency, interval } = rule;
  const counted = fromTick
    ? countingFromTick(frequency, interval)
    : repeatOn(frequency, date, interval);
  return { rule: endingBy(counted, rule), fromTick };
}

/** A weekly rule with a day more, or without one it had. It always keeps a day. */
export function withDayTurned(rule: SeriesRule, day: Weekday): SeriesRule {
  if (rule.frequency !== "weekly") return rule;
  const days = weekdays.filter((each) => (each === day) !== rule.days.includes(each));
  return days.length === 0 ? rule : { ...rule, days };
}

/** The ways a monthly rule can fall on `date`, for a rule that's as often as this one and ends as it
 *  does: its day of the month, its weekday's place in the month, and in the month's last week, the
 *  last such weekday. */
export function waysInMonth(rule: SeriesRule, date: string): SeriesRule[] {
  const day = Number(date.slice(8));
  const weekday = weekdayOn(date);
  const nth = Math.ceil(day / 7);
  const onWeekday = (place: number): SeriesRule => {
    return { frequency: "monthly", interval: 1, on: { weekday, nth: place } };
  };
  const ways = [
    repeatOn("monthly", date),
    ...(nth < 5 ? [onWeekday(nth)] : []),
    ...(day + 7 > daysIn(monthOf(date)) ? [onWeekday(-1)] : []),
  ];
  return ways.map((way) => endingBy({ ...way, interval: rule.interval }, rule));
}

/** A rule that ends some other way, or never. */
export function endingBy(rule: SeriesRule, { until, count }: RepeatEnd): SeriesRule {
  const { until: _, count: __, ...endless } = rule;
  return {
    ...endless,
    ...(until === undefined ? {} : { until }),
    ...(count === undefined ? {} : { count }),
  };
}

/** How many dates of something that repeats are before the one it's on now. */
export function datesPassed(item: SeriesItem, current: OccurrenceValue | null): number {
  const repeating = repeatingOf(item);
  if (!repeating || !item.when || !current) return 0;
  return datesBefore(repeating.rule, dayOf(item.when.starts), current.occurrence);
}

/** What an item becomes once it repeats some other way, or starts to. With only another end, it keeps
 *  the dates it had. Any other rule goes on from the date it's on now, `current`, or from today
 *  without one, with the dates it had left, and from the rule's first when that isn't one of its. */
export function onceRepeating(
  item: SeriesItem | null,
  { rule, fromTick }: Repeating,
  current: OccurrenceValue | null,
  today: string,
): Required<Pick<SeriesItem, "repeat" | "repeatFrom">> & { when: WhenValue } {
  const repeatFrom = fromTick ? RepeatFrom.TICK : RepeatFrom.SCHEDULE;
  const usual = item?.when ?? { starts: today, ends: "", timeZone: "" };
  const known = item && repeatingOf(item);
  if (known?.fromTick === fromTick && isSameRule(endingBy(known.rule, {}), endingBy(rule, {}))) {
    return { when: usual, repeat: formatRepeat(rule), repeatFrom };
  }
  const when = current?.when ?? usual;
  const repeat = formatRepeat(withoutDates(rule, item ? datesPassed(item, current) : 0));
  const day = dayOf(when.starts);
  if (fromTick || fallsOn(rule, day)) return { when, repeat, repeatFrom };
  if (known && current && fallsOn(rule, current.occurrence)) {
    return { when: movedTo(usual, current.occurrence), repeat, repeatFrom };
  }
  const first = firstOccurrence({ ...rule, interval: 1 }, day) ?? day;
  return { when: movedTo(when, first), repeat, repeatFrom };
}

function withItsDays(rule: SeriesRule, { starts }: WhenValue): SeriesRule {
  const [month = 1, day = 1] = dayOf(starts).split("-").slice(1).map(Number);
  switch (rule.frequency) {
    case "daily":
      return rule;
    case "weekly":
      return rule.days.length > 0 ? rule : { ...rule, days: [weekdayOn(dayOf(starts))] };
    case "monthly":
      return rule.on ? rule : { ...rule, on: { day } };
    case "yearly":
      return rule.on ? rule : { ...rule, on: { month, day } };
  }
}

function countingFromTick(frequency: RepeatRule["frequency"], interval: number): SeriesRule {
  switch (frequency) {
    case "daily":
      return { frequency, interval };
    case "weekly":
      return { frequency, interval, days: [] };
    case "monthly":
    case "yearly":
      return { frequency, interval, on: null };
  }
}

function everyDay(rule: SeriesRule): SeriesRule {
  const isDaily = rule.frequency === "weekly" && rule.interval === 1 && rule.days.length === 7;
  return isDaily ? endingBy({ frequency: "daily", interval: 1 }, rule) : rule;
}

function fallsOn(rule: SeriesRule, day: string): boolean {
  return firstOccurrence(rule, day) === day;
}
