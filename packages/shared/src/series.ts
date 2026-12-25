import { addDays, daysBetween, isIsoDate } from "./dates";
import { RepeatFrom } from "./gen/foyer/documents/v1/item_pb";
import { dayOf, lastDayOf, movedTo, type WhenValue } from "./item";
import {
  datesBefore,
  datesOf,
  formatRepeat,
  nextDateFromTick,
  parseRepeat,
  type SeriesRule,
} from "./repeat";
import { shownIn } from "./time-zone";

/** What decides the dates an item is on. */
export type SeriesItem = {
  task: boolean;
  when?: WhenValue | undefined;
  repeat: string;
  repeatFrom: RepeatFrom;
};

/** One date of something that repeats, moved or skipped on its own, or neither once it's put back. */
export type ChangedDate = { occurrence: string; when?: WhenValue | undefined; skipped: boolean };

/** What became of single dates of something that repeats: the changed ones, and the days a task was
 *  ticked for. */
export type SeriesHistory = { changed?: Iterable<ChangedDate>; ticked?: Iterable<string> };

/** A date an item is on: the day that names it, empty for something that doesn't repeat, and when it
 *  is, which differs once it's moved. */
export type OccurrenceValue = { occurrence: string; when: WhenValue };

/** Why something then can't repeat by this rule, as a sentence, or null if it can. An empty rule is
 *  for something that doesn't. */
export function repeatProblem(
  repeat: string,
  repeatFrom: RepeatFrom,
  when: WhenValue | null,
): string | null {
  if (repeat === "") return null;
  if (!when) return "Something needs a date to repeat.";
  if (!parseRepeat(repeat)) return "Foyer can't repeat something by this rule.";
  if (repeatFrom === RepeatFrom.SCHEDULE || repeatFrom === RepeatFrom.TICK) return null;
  return "A rule must say where the next date comes from.";
}

/** Whether something repeats on a day by its rule, even if that date was moved or skipped. */
export function repeatsOn(item: SeriesItem, day: string): boolean {
  if (!item.when || item.repeat === "") return false;
  for (const date of datesFrom(item, item.when, day)) return date === day;
  return false;
}

/** Every date an item is on from a day to another, in the order a clock in a time zone shows them. A
 *  task that repeats from the day it's ticked has only its current one, as nobody knows the next. */
export function occurrencesBetween(
  item: SeriesItem,
  history: SeriesHistory,
  { from, to, timeZone }: { from: string; to: string; timeZone: string },
): OccurrenceValue[] {
  const { when } = item;
  if (!when) return [];
  const found: { value: OccurrenceValue; shown: WhenValue }[] = [];
  const add = (value: OccurrenceValue | null) => {
    if (!value) return;
    const shown = shownIn(value.when, timeZone);
    if (dayOf(shown.starts) <= to && lastDayOf(shown) >= from) found.push({ value, shown });
  };
  if (item.repeat === "") {
    add({ occurrence: "", when });
  } else if (repeatsFromTick(item)) {
    add(currentOccurrence(item, history, from, timeZone));
  } else {
    const changed = changedDates(history);
    for (const day of datesFrom(item, when, addDays(from, -reach(when)))) {
      if (day > addDays(to, zoneReach)) break;
      if (!changed.has(day)) add({ occurrence: day, when: movedTo(when, day) });
    }
    for (const moved of movedDates(item, changed)) add(moved);
  }
  return found
    .sort((a, b) =>
      a.shown.starts < b.shown.starts ? -1 : a.shown.starts > b.shown.starts ? 1 : 0,
    )
    .map(({ value }) => value);
}

/** The date something is on now, or null without one, or once each was skipped. A task stays on its
 *  first date until it's ticked, however late. Anything else moves on once a date's last day is over,
 *  and stays on its last one. */
export function currentOccurrence(
  item: SeriesItem,
  history: SeriesHistory,
  today: string,
  timeZone: string,
): OccurrenceValue | null {
  const { when } = item;
  if (!when) return null;
  if (item.repeat === "") return { occurrence: "", when };
  const changed = changedDates(history);
  const on = (day: string) => ({
    occurrence: day,
    when: changed.get(day)?.when ?? movedTo(when, day),
  });
  if (item.task) {
    for (const day of datesFrom(item, when)) if (!changed.get(day)?.skipped) return on(day);
    return null;
  }

  const shown = (value: OccurrenceValue) => shownIn(value.when, timeZone);
  const isOver = (value: OccurrenceValue) => lastDayOf(shown(value)) < today;
  let next: OccurrenceValue | null = null;
  let last: OccurrenceValue | null = null;
  const consider = (value: OccurrenceValue) => {
    const { starts } = shown(value);
    if (isOver(value)) last = last && shown(last).starts > starts ? last : value;
    else next = next && shown(next).starts <= starts ? next : value;
  };
  for (const moved of movedDates(item, changed)) consider(moved);
  for (const day of datesFrom(item, when, addDays(today, -reach(when)))) {
    if (changed.has(day)) continue;
    consider(on(day));
    if (!isOver(on(day))) break;
  }
  if (next) return next;
  for (const day of datesFrom(item, when)) if (!changed.has(day)) consider(on(day));
  return last;
}

/** The date of something that repeats that a day names, moved or not, or null once it isn't still to
 *  come: it was skipped or ticked, or the rule no longer falls on that day. */
export function occurrenceStillOn(
  item: SeriesItem,
  history: SeriesHistory,
  day: string,
): OccurrenceValue | null {
  if (!item.when || !isIsoDate(day) || !repeatsOn(item, day)) return null;
  if (item.task && [...(history.ticked ?? [])].includes(day)) return null;
  const changed = changedDates(history).get(day);
  if (changed?.skipped) return null;
  return { occurrence: day, when: changed?.when ?? movedTo(item.when, day) };
}

/** The dates something is on after one of them, `count` of them at most, in order. Those that were
 *  skipped or ticked aren't among them. */
export function occurrencesAfter(
  item: SeriesItem,
  history: SeriesHistory,
  occurrence: string,
  count: number,
): OccurrenceValue[] {
  const { when } = item;
  if (!when || item.repeat === "") return [];
  const changed = changedDates(history);
  const ticked = new Set(item.task ? history.ticked : []);
  const next: OccurrenceValue[] = [];
  for (const day of datesFrom(item, when, addDays(occurrence, 1))) {
    if (next.length === count) break;
    if (changed.get(day)?.skipped || ticked.has(day)) continue;
    next.push({ occurrence: day, when: changed.get(day)?.when ?? movedTo(when, day) });
  }
  return next.sort((a, b) => (a.when.starts < b.when.starts ? -1 : 1));
}

/** Where a repeating task goes once an occurrence is ticked on `today`: its next date that hasn't
 *  passed, been skipped or been ticked, and its rule with the dates it has left. Null after its last. */
export function afterTick(
  item: SeriesItem,
  history: SeriesHistory,
  occurrence: string,
  today: string,
): { when: WhenValue; repeat: string } | null {
  const { when } = item;
  const rule = item.repeat === "" ? null : parseRepeat(item.repeat);
  if (!when || !rule) return null;
  const goTo = (day: string, used: number) => ({
    when: movedTo(when, day),
    repeat: countedOn(item.repeat, rule, -used),
  });
  if (repeatsFromTick(item)) {
    const used = datesBefore(rule, dayOf(when.starts), addDays(occurrence, 1));
    const next = nextDateFromTick({ ...rule, orLastDay: true }, occurrence, today);
    const isLast = rule.count !== undefined && used >= rule.count;
    if (next === null || isLast || next > (rule.until ?? next)) return null;
    return goTo(next, used);
  }
  const changed = changedDates(history);
  const ticked = new Set(history.ticked);
  let used = 0;
  for (const day of datesFrom(item, when)) {
    const passed = dayOf(changed.get(day)?.when?.starts ?? day) <= today;
    const taken = passed || ticked.has(day) || changed.get(day)?.skipped;
    if (day > occurrence && !taken) return goTo(day, used);
    used += 1;
  }
  return null;
}

/** Where a repeating task goes back to once the tick that moved it on is taken away. */
export function beforeTick(
  item: SeriesItem & { when: WhenValue },
  occurrence: string,
): { when: WhenValue; repeat: string } {
  const { when, repeat } = item;
  const rule = parseRepeat(repeat);
  const back = movedTo(when, occurrence);
  if (rule?.count === undefined) return { when: back, repeat };
  const { count: _, ...endless } = rule;
  const used = repeatsFromTick(item)
    ? 1
    : datesBefore(endless as SeriesRule, occurrence, dayOf(when.starts));
  return { when: back, repeat: countedOn(repeat, rule, used) };
}

/** The occurrence a tick on a task is for: the current one of the first thing that repeats, among
 *  the task and what it's inside, given from the task outwards, or empty when none does. */
export function occurrenceOf(
  outwards: Iterable<{ item: SeriesItem; history: SeriesHistory }>,
  today: string,
  timeZone: string,
): string {
  for (const { item, history } of outwards) {
    if (item.repeat === "" || !item.when) continue;
    const current = currentOccurrence(item, history, today, timeZone);
    return current?.occurrence ?? dayOf(item.when.starts);
  }
  return "";
}

/** Whether a task's next date comes from the day it's ticked, so only its current one is known. */
export function repeatsFromTick(item: Pick<SeriesItem, "task" | "repeatFrom">): boolean {
  return item.task && item.repeatFrom === RepeatFrom.TICK;
}

const zoneReach = 2;

function reach(when: WhenValue): number {
  return daysBetween(dayOf(when.starts), lastDayOf(when)) + zoneReach;
}

function datesFrom({ repeat }: SeriesItem, when: WhenValue, from?: string): Iterable<string> {
  const rule = parseRepeat(repeat);
  const start = dayOf(when.starts);
  if (rule) return datesOf(rule, start, from !== undefined && from > start ? from : start);
  return from === undefined || start >= from ? [start] : [];
}

function changedDates({ changed = [] }: SeriesHistory): Map<string, ChangedDate> {
  const dates = [...changed].filter(({ when, skipped }) => when || skipped);
  return new Map(dates.map((date) => [date.occurrence, date]));
}

function* movedDates(item: SeriesItem, changed: Map<string, ChangedDate>) {
  for (const { occurrence, when } of changed.values()) {
    if (when && repeatsOn(item, occurrence)) yield { occurrence, when };
  }
}

function countedOn(repeat: string, rule: SeriesRule, by: number): string {
  return rule.count === undefined ? repeat : formatRepeat({ ...rule, count: rule.count + by });
}
