import { type DatedItem, datesBetween, holdsOn, timeOfDay } from "@foyer/shared/documents";
import { dayOfWords, repeatWords, timeWords } from "../household/date-words";
import { type DatedFacts, datedFacts, spaceName } from "../household/item-facts";
import type { Clock, HouseholdView } from "../household/view";
import { type Block, blocksOf, firstHourOf } from "./day-layout";
import { type DatedEvent, type EventFacts, eventFacts, otherEventsBetween } from "./other-events";

/** What a day of the calendar shows of something: what a list does, whether it's only to come, and
 *  the whole of it in words, for screen readers. */
export type OnDay = DatedFacts & { isToCome: boolean; spoken: string };

type AtHour = Omit<Block, "date"> & { hours: string };

/** Something at an hour, and when it starts and ends in words. */
export type HourFacts = OnDay & AtHour;

/** An event from another Google calendar at an hour, and when it starts and ends in words. */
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

/** What a day of the calendar shows, but for the tasks with only that day, which it counts. */
export function dayFacts(view: HouseholdView, clock: Clock, day: string): DayFacts {
  const holds = holdsOn(datesBetween(view, clock, day, day), day);
  const others = holdsOn(otherEventsBetween(view, clock, day, day), day);
  const blocks = blocksOf<DatedItem | DatedEvent>([...holds.hours, ...others.hours]);
  const onDay = (date: DatedItem, says: string): OnDay => {
    const facts = datedFacts(view, date, { clock, day });
    const { title, repeat, spaceId } = date.item;
    const spoken = [title || "No name", says, repeatWords(repeat), spaceName(view, spaceId)];
    return { ...facts, isToCome: date.isToCome, spoken: spoken.filter(Boolean).join(", ") };
  };
  const whichDay = ({ first, last, when }: DatedItem | DatedEvent) =>
    first === last ? "" : dayOfWords(when, day, clock).replace("Day", "day");
  return {
    names: [
      ...holds.names.map((date) => {
        const which = whichDay(date);
        return { ...onDay(date, which), which };
      }),
      ...others.names.map((event) => {
        const which = whichDay(event);
        return { ...eventFacts(event, which, clock), which };
      }),
    ],
    hours: blocks.map(({ date, ...block }) => {
      const hours = hoursWords(block.at, block.minutes);
      return "item" in date
        ? { ...onDay(date, hours), ...block, hours }
        : { ...eventFacts(date, hours, clock), ...block, hours };
    }),
    firstHour: firstHourOf(blocks),
    tasks: holds.tasks.length,
    toDo: holds.tasks.filter(({ tick }) => tick === null).length,
  };
}

/** When something starts and ends, `at` some minutes into a day, in words: "15:30 to 17:00". */
export function hoursWords(at: number, minutes: number): string {
  return [at, at + minutes].map((each) => timeWords(timeOfDay(each))).join(" to ");
}
