import { timestampMs } from "@bufbuild/protobuf/wkt";
import { showsOnDays } from "./budget";
import { addDays } from "./dates";
import type { Item, Tick } from "./gen/foyer/documents/v1/item_pb";
import { SpaceKind } from "./gen/foyer/documents/v1/space_pb";
import { dayOf, lastDayOf, movedTo, timeOf, type WhenValue } from "./item";
import {
  currentOccurrence,
  type OccurrenceValue,
  occurrenceOf,
  occurrencesBetween,
  type SeriesHistory,
} from "./series";
import { minutesIntoDay, minutesOf } from "./time";
import { shownIn } from "./time-zone";

/** The day it is somewhere, and its time zone, an IANA name such as "Europe/Madrid". */
export type Clock = { today: string; timeZone: string };

/** What decides which days a household's items are on, as one member sees them. */
export type DatedHousehold = {
  items: Iterable<Item>;
  /** The spaces people made, in the member's order, without the archived ones. */
  spaces: readonly Item[];
  item: (id: string) => Item | undefined;
  historyOf: (itemId: string) => SeriesHistory;
  ticksOf: (itemId: string) => readonly Tick[];
  /** The occurrence a tick on a task is for now: its own, or of what it's inside. */
  occurrenceOf: (item: Item, clock: Clock) => string;
};

/** One date an item is on. */
export type DatedItem = OccurrenceValue & {
  item: Item;
  /** When it is, as the clock shows it, with the first day it's on and the last. */
  shown: WhenValue;
  first: string;
  last: string;
  /** The occurrence a tick on it is for, or for a habit, the day, and the tick it has. */
  ticksFor: string;
  tick: Tick | null;
  /** Whether it's a later date of something that repeats than the one it's on now, or of a habit,
   *  than today. */
  isToCome: boolean;
  /** Where a calendar has it: at an hour, across several days, among the tasks of a day, or by its
   *  name on that day. */
  place: "hour" | "days" | "task" | "name";
};

/** What a day of the calendar holds: what has an hour, what's named above the hours, and the tasks
 *  with only that day. */
export type DayHolds<Dated = DatedItem> = { hours: Dated[]; names: Dated[]; tasks: Dated[] };

/** Every date something is on from a day to another, in the order they start, with those a repeating
 *  task was ticked for. Things without a time go by their space. */
export function datesBetween(
  household: DatedHousehold,
  clock: Clock,
  from: string,
  to: string,
): DatedItem[] {
  const rank = spaceRank(household);
  return datedItems(household)
    .flatMap((item) => datesOfItem(household, clock, item, from, to))
    .sort(
      (one, other) =>
        compare(one.first, other.first) ||
        compare(timeOf(one.shown.starts), timeOf(other.shown.starts)) ||
        rank(one.item) - rank(other.item) ||
        compare(one.item.id, other.item.id),
    );
}

/** What a day holds of `dates`, such as those `datesBetween` gives. */
export function holdsOn<Dated extends Pick<DatedItem, "first" | "last" | "place">>(
  dates: readonly Dated[],
  day: string,
): DayHolds<Dated> {
  const on = dates.filter(({ first, last }) => first <= day && day <= last);
  const placed = (place: DatedItem["place"]) => on.filter((date) => date.place === place);
  return {
    hours: placed("hour"),
    names: [...placed("name"), ...placed("days")],
    tasks: placed("task"),
  };
}

/** What's on Today, in order: late tasks, the oldest first, then what starts today at a time, then
 *  the other tasks, with the habits, and what isn't one, both by space. A task ticked today stays in
 *  its place, and one that repeats is there once, however many of its dates went by. */
export function onToday(household: DatedHousehold, clock: Clock): DatedItem[] {
  const rank = spaceRank(household);
  const { today } = clock;
  const part = (date: DatedItem) =>
    date.last < today
      ? 0
      : date.first === today && timeOf(date.shown.starts) !== ""
        ? 1
        : canBeTicked(date.item)
          ? 2
          : 3;
  return datedItems(household)
    .flatMap((item) => todayOf(household, clock, item))
    .sort((one, other) => {
      const [mine, its] = [part(one), part(other)];
      const byTime = compare(one.shown.starts, other.shown.starts);
      const bySpace = rank(one.item) - rank(other.item);
      return (
        mine - its || (mine < 2 ? byTime : bySpace || byTime) || compare(one.item.id, other.item.id)
      );
    });
}

/** The occurrence a tick on a task is for now: its own, or of the nearest thing it's inside that
 *  repeats, or empty when nothing does. */
export function occurrenceNow(
  household: Pick<DatedHousehold, "item" | "historyOf">,
  item: Item,
  { today, timeZone }: Clock,
): string {
  return occurrenceOf(outwardsFrom(household, item), today, timeZone);
}

/** The next thing in a space that people made, wherever in it that is, when it's at most seven days
 *  away, or null. What has a time counts until it starts, which `minute` tells, the minutes of today
 *  that have gone by. It goes before what's only on that day, tasks first, as on Today. A task counts
 *  just on the date it's on now, so not while it's late. */
export function comingUp(
  household: DatedHousehold,
  clock: Clock & { minute: number },
  spaceId: string,
): DatedItem | null {
  if (household.item(spaceId)?.space?.kind !== SpaceKind.ORDINARY) return null;
  const { today, minute } = clock;
  const isAhead = ({ first, shown }: DatedItem) => {
    const time = timeOf(shown.starts);
    return first > today || (first === today && (time === "" || minutesOf(time) > minute));
  };
  const part = ({ item, shown }: DatedItem) =>
    timeOf(shown.starts) !== "" ? 0 : canBeTicked(item) ? 1 : 2;
  const [next = null] = datedItems(household)
    .filter((item) => item.spaceId === spaceId)
    .flatMap((item) => datesOfItem(household, clock, item, today, addDays(today, comingDays)))
    .filter((date) => date.tick === null && isAhead(date) && !(date.item.task && date.isToCome))
    .sort(
      (one, other) =>
        compare(one.first, other.first) ||
        part(one) - part(other) ||
        compare(one.shown.starts, other.shown.starts) ||
        compare(one.item.id, other.item.id),
    );
  return next;
}

function* outwardsFrom(
  household: Pick<DatedHousehold, "item" | "historyOf">,
  item: Item,
): Iterable<{ item: Item; history: SeriesHistory }> {
  const seen = new Set<string>();
  for (let at: Item | undefined = item; at && !seen.has(at.id); at = household.item(at.parentId)) {
    if (at.space) return;
    seen.add(at.id);
    yield { item: at, history: household.historyOf(at.id) };
  }
}

function datedItems(household: DatedHousehold): Item[] {
  return [...household.items].filter((item) => {
    if (!item.when || item.space || !showsOnDays(item) || item.habit?.endedAt) return false;
    return household.item(item.spaceId)?.space?.archived === false;
  });
}

/** Every date an item is on from a day to another, with those a repeating task was ticked for, in no
 *  order. */
export function datesOfItem(
  household: DatedHousehold,
  clock: Clock,
  item: Item,
  from: string,
  to: string,
): DatedItem[] {
  const history = household.historyOf(item.id);
  const { timeZone } = clock;
  const found = occurrencesBetween(item, history, { from, to, timeZone });
  const known = new Set(found.map(({ occurrence }) => occurrence));
  const ticked = tickedDates(household, item).filter(({ occurrence }) => !known.has(occurrence));
  if (found.length + ticked.length === 0) return [];
  const current = currentOf(household, clock, item);
  return [...found, ...ticked]
    .map((value) => dateOf(household, clock, item, value, current))
    .filter(({ first, last }) => first <= to && last >= from);
}

function todayOf(household: DatedHousehold, clock: Clock, item: Item): DatedItem[] {
  const { today, timeZone } = clock;
  const isToday = ({ doneAt }: Tick) => {
    const at = doneAt ? minutesIntoDay(timestampMs(doneAt), today, timeZone) : 0;
    return at >= 0 && at < wholeDay;
  };
  const stays = ({ tick }: DatedItem) => tick === null || !item.task || isToday(tick);
  const on = datesOfItem(household, clock, item, today, today).filter(stays);
  if (!item.task) return on;
  const current = currentOf(household, clock, item);
  const past = [...(current ? [current] : []), ...tickedDates(household, item)]
    .map((value) => dateOf(household, clock, item, value, current))
    .filter((date) => date.last < today && stays(date));
  const late = past.find(({ tick }) => tick === null) ?? past.at(-1);
  if (!late) return on;
  return late.tick ? [late, ...on.filter(({ tick }) => tick !== null)] : [late];
}

function dateOf(
  household: DatedHousehold,
  clock: Clock,
  item: Item,
  { occurrence, when }: OccurrenceValue,
  current: OccurrenceValue | null,
): DatedItem {
  const { today } = clock;
  const shown = shownIn(when, clock.timeZone);
  const [first, last] = [dayOf(shown.starts), lastDayOf(shown)];
  const isTaskAlone = item.task && occurrence === "";
  const ticksFor = item.habit
    ? first <= today && today <= last
      ? today
      : first
    : isTaskAlone
      ? household.occurrenceOf(item, clock)
      : occurrence;
  const ticks = canBeTicked(item) ? household.ticksOf(item.id) : [];
  return {
    item,
    occurrence,
    when,
    shown,
    first,
    last,
    ticksFor,
    tick: ticks.find((tick) => tick.occurrence === ticksFor) ?? null,
    isToCome: item.habit ? first > today : current !== null && occurrence > current.occurrence,
    place:
      first !== last
        ? "days"
        : timeOf(shown.starts) !== ""
          ? "hour"
          : canBeTicked(item)
            ? "task"
            : "name",
  };
}

function currentOf(
  household: DatedHousehold,
  { today, timeZone }: Clock,
  item: Item,
): OccurrenceValue | null {
  return currentOccurrence(item, household.historyOf(item.id), today, timeZone);
}

function tickedDates(household: DatedHousehold, item: Item): OccurrenceValue[] {
  const { when, repeat, task } = item;
  if (!when || !task || repeat === "") return [];
  const moved = new Map(
    [...(household.historyOf(item.id).changed ?? [])].map((date) => [date.occurrence, date.when]),
  );
  return household
    .ticksOf(item.id)
    .filter(({ occurrence }) => occurrence !== "")
    .map(({ occurrence }) => ({
      occurrence,
      when: moved.get(occurrence) ?? movedTo(when, occurrence),
    }));
}

function spaceRank(household: DatedHousehold): (item: Item) => number {
  const ranks = new Map(household.spaces.map(({ id }, index) => [id, index]));
  return ({ spaceId }) => {
    const rank = ranks.get(spaceId);
    if (rank !== undefined) return rank;
    const isInbox = household.item(spaceId)?.space?.kind === SpaceKind.INBOX;
    return ranks.size + (isInbox ? 1 : 0);
  };
}

/** Whether an item takes ticks: a task does, and so does a habit, on any day. */
export function canBeTicked({ task, habit }: Pick<Item, "task"> & Partial<Item>): boolean {
  return task || habit !== undefined;
}

const wholeDay = 24 * 60;
const comingDays = 7;

function compare(one: string, other: string): number {
  return one < other ? -1 : one > other ? 1 : 0;
}
