import { datesBetween, holdsOn, timeOfDay } from "@foyer/shared/documents";
import { dayOfWords, repeatWords, timeWords } from "../household/date-words";
import { type DatedFacts, datedFacts, spaceName } from "../household/item-facts";
import type { Clock, HouseholdView } from "../household/view";
import { type Block, blocksOf, firstHourOf } from "./day-layout";

/** What a day of the calendar shows of something: what a list does, whether it's only to come, and
 *  the whole of it in words, for screen readers. */
export type OnDay = DatedFacts & { isToCome: boolean; spoken: string };

/** Something at an hour, and when it starts and ends in words. */
export type HourFacts = OnDay & Omit<Block, "date"> & { hours: string };

/** Something named above the hours, with which of its days it is when it lasts several. */
export type NameFacts = OnDay & { which: string };

/** What a day of the calendar shows. */
export type DayFacts = {
  names: NameFacts[];
  hours: HourFacts[];
  firstHour: number;
  /** How many of the tasks with only that day there are, and how many are still to do. */
  tasks: number;
  toDo: number;
};

/** What a day of the calendar shows, but for the tasks with only that day, which it counts. */
export function dayFacts(view: HouseholdView, clock: Clock, day: string): DayFacts {
  const holds = holdsOn(datesBetween(view, clock, day, day), day);
  const blocks = blocksOf(holds.hours);
  const onDay = (date: Block["date"], says: string): OnDay => {
    const facts = datedFacts(view, date, { clock, day });
    const { title, repeat, spaceId } = date.item;
    const spoken = [title || "No name", says, repeatWords(repeat), spaceName(view, spaceId)];
    return { ...facts, isToCome: date.isToCome, spoken: spoken.filter(Boolean).join(", ") };
  };
  return {
    names: holds.names.map((date) => {
      const which =
        date.first === date.last ? "" : dayOfWords(date.when, day, clock).replace("Day", "day");
      return { ...onDay(date, which), which };
    }),
    hours: blocks.map(({ date, ...block }) => {
      const hours = hoursWords(block.at, block.minutes);
      return { ...onDay(date, hours), ...block, hours };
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
