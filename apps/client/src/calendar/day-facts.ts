import {
  type DatedEvent,
  type DatedItem,
  datesBetween,
  holdsOn,
  onToday,
  timeOf,
  timeOfDay,
} from "@foyer/shared";
import { dayOfWords, timeWords, whenWords } from "../household/date-words";
import { type DatedFacts, datedFacts, spaceName } from "../household/item-facts";
import type { Clock, HouseholdView } from "../household/view";
import { type Block, blocksOf, firstHourOf } from "./day-layout";
import {
  type EventFacts,
  eventFacts,
  otherEventsBetween,
  otherEventsInMonth,
} from "./other-events";

/** What a day of the calendar shows of something: what a list does, and the whole of it in words, for
 *  screen readers. */
export type OnDay = DatedFacts & { spoken: string };

type AtHour = Omit<Block, "date"> & { hours: string; starts: string };

/** Something at an hour, and in words, when it starts and ends, and only when it starts. */
export type HourFacts = OnDay & AtHour;

/** An event from another Google calendar at an hour, with the same words. */
export type EventHourFacts = EventFacts & AtHour;

type Which = { which: string };

/** Something named above the hours, with which of its days it is when it lasts several. */
export type NameFacts = OnDay & Which;

/** An event from another Google calendar named above the hours, with which of its days it is when it
 *  lasts several. */
export type EventNameFacts = EventFacts & Which;

/** What a day of the calendar shows. Only what's Foyer's is counted among its tasks. */
export type DayFacts = {
  names: (NameFacts | EventNameFacts)[];
  hours: (HourFacts | EventHourFacts)[];
  firstHour: number;
  /** How many of the tasks with only that day there are, and how many are still to do. */
  tasks: number;
  toDo: number;
};

type Days = { first: string; last: string; starts: string };

/** Something that lasts several days, with the first and the last of them, and the time it starts, or
 *  empty without one. */
export type LongFacts = OnDay & Days;

/** An event from another Google calendar that lasts several days. */
export type EventLongFacts = EventFacts & Days;

/** What several days side by side show: each of them, and what lasts more than one. */
export type DaysFacts = {
  days: (DayFacts & { day: string })[];
  lasting: (LongFacts | EventLongFacts)[];
};

/** What a day of the calendar shows, but for the tasks with only that day, which it counts. */
export function dayFacts(view: HouseholdView, clock: Clock, day: string): DayFacts {
  const dates = datesBetween(view, clock, day, day);
  return factsOn(view, clock, day, dates, otherEventsBetween(view, clock, day, day));
}

/** What today shows on its own page: what a day of the calendar does, with the late tasks counted
 *  among those to do. */
export function todayFacts(view: HouseholdView, clock: Clock): DayFacts {
  const tasks = tasksOfToday(view, clock);
  return { ...dayFacts(view, clock, clock.today), ...countsOf(tasks) };
}

/** The tasks that wait above the hours of today: the late ones, the oldest first, whether they had a
 *  time or not, and those of today without one. */
export function tasksOfToday(view: HouseholdView, clock: Clock): DatedItem[] {
  return onToday(view, clock).filter(({ last, place }) => last < clock.today || place === "task");
}

/** What days one after another show. What lasts several isn't among the names of each. */
export function daysFacts(view: HouseholdView, clock: Clock, days: readonly string[]): DaysFacts {
  return factsOfDays(view, clock, days, otherEventsBetween);
}

/** What the days of a month's weeks show. Events from the member's other Google calendars are there
 *  only if they have the month show them. */
export function daysOfMonthFacts(
  view: HouseholdView,
  clock: Clock,
  days: readonly string[],
): DaysFacts {
  return factsOfDays(view, clock, days, otherEventsInMonth);
}

function factsOfDays(
  view: HouseholdView,
  clock: Clock,
  days: readonly string[],
  eventsOf: typeof otherEventsBetween,
): DaysFacts {
  const [from = clock.today, to = from] = [days[0], days.at(-1)];
  const dates = datesBetween(view, clock, from, to);
  const events = eventsOf(view, clock, from, to);
  const isLong = ({ place }: Pick<DatedItem, "place">) => place === "days";
  const isShort = (date: Pick<DatedItem, "place">) => !isLong(date);
  const [short, shortEvents] = [dates.filter(isShort), events.filter(isShort)];
  const daysOf = ({ first, last, shown }: DatedItem | DatedEvent): Days => ({
    first,
    last,
    starts: timeWords(timeOf(shown.starts)),
  });
  return {
    days: days.map((day) => ({ day, ...factsOn(view, clock, day, short, shortEvents) })),
    lasting: [
      ...dates.filter(isLong).map((date) => ({
        ...onDay(view, clock, date.first, date, whenWords(date.when, clock)),
        ...daysOf(date),
      })),
      ...events.filter(isLong).map((event) => ({
        ...eventFacts(event, whenWords(event.when, clock), clock),
        ...daysOf(event),
      })),
    ],
  };
}

/** An event from another Google calendar in the list of a day, which says when it is that day and
 *  whose it is, each a piece of its own. */
export type EventOfDay = EventFacts & { says: string[] };

/** The events of a day from other Google calendars, those at an hour first. */
export function eventsOfDay(view: HouseholdView, clock: Clock, day: string): EventOfDay[] {
  const { hours, names } = holdsOn(otherEventsBetween(view, clock, day, day), day);
  return [...hours, ...names].map((event) => {
    const { shown, first, last, when } = event;
    const isLong = first !== last;
    const until = timeOf(shown.ends);
    const [at, ends] = [timeWords(timeOf(shown.starts)), timeWords(until)];
    const says = isLong ? dayOfWords(when, day, clock) : at && ends ? `${at} to ${ends}` : at;
    const facts = eventFacts(event, says, clock);
    return { ...facts, says: [says, facts.calendar].filter(Boolean) };
  });
}

function factsOn(
  view: HouseholdView,
  clock: Clock,
  day: string,
  dates: readonly DatedItem[],
  events: readonly DatedEvent[],
): DayFacts {
  const [holds, others] = [holdsOn(dates, day), holdsOn(events, day)];
  const blocks = blocksOf<DatedItem | DatedEvent>([...holds.hours, ...others.hours]);
  const whichDay = ({ first, last, when }: DatedItem | DatedEvent) =>
    first === last ? "" : dayOfWords(when, day, clock).replace("Day", "day");
  return {
    names: [
      ...holds.names.map((date) => {
        const which = whichDay(date);
        return { ...onDay(view, clock, day, date, which), which };
      }),
      ...others.names.map((event) => {
        const which = whichDay(event);
        return { ...eventFacts(event, which, clock), which };
      }),
    ],
    hours: blocks.map(({ date, ...block }) => {
      const hours = hoursWords(block.at, block.minutes);
      const starts = timeWords(timeOfDay(block.at));
      return "item" in date
        ? { ...onDay(view, clock, day, date, hours), ...block, hours, starts }
        : { ...eventFacts(date, hours, clock), ...block, hours, starts };
    }),
    firstHour: firstHourOf(blocks),
    ...countsOf(holds.tasks),
  };
}

function countsOf(tasks: readonly DatedItem[]): Pick<DayFacts, "tasks" | "toDo"> {
  return { tasks: tasks.length, toDo: tasks.filter(({ tick }) => tick === null).length };
}

function onDay(
  view: HouseholdView,
  clock: Clock,
  day: string,
  date: DatedItem,
  says: string,
): OnDay {
  const { title, spaceId } = date.item;
  const facts = datedFacts(view, date, { clock, day });
  const { often = "" } = facts.details;
  const spoken = [title || "No name", says, often, spaceName(view, spaceId)];
  return {
    ...facts,
    spoken: spoken.filter(Boolean).join(", "),
  };
}

/** When something starts and ends, `at` some minutes into a day, in words: "15:30 to 17:00". */
export function hoursWords(at: number, minutes: number): string {
  return [at, at + minutes].map((each) => timeWords(timeOfDay(each))).join(" to ");
}
