import { type DatedEvent, type DatedItem, datesBetween, holdsOn, overAt } from "@foyer/shared";
import type { Hue } from "../design/colours";
import { hueOf, placeOf, whenOver } from "../household/item-facts";
import type { Clock, HouseholdView } from "../household/view";
import { byTime, type Lane, lanesIn, lanesOver, weeksOf } from "./month-layout";
import { otherEventsInMonth } from "./other-events";

/** What the calendar shows of something: its name in the colour of its space. */
type Named = {
  place: string;
  name: string;
  hue: Hue | null;
  isDone: boolean;
  isToCome: boolean;
  overAt: string | null;
};

/** Something that lasts several days, as a bar across a week. */
export type Bar = Named & Lane;

/** What a day of the month shows: what has a name there, how many bars go over it, and how many tasks
 *  with only that date are still to do. */
export type MonthDay = {
  day: string;
  isInMonth: boolean;
  lanes: number;
  names: (Named & { hasTime: boolean })[];
  toDo: number;
};

/** A week of the month. */
export type MonthWeek = { days: MonthDay[]; bars: Bar[] };

/** What a month shows, week by week, the days of the months around it with them. Events from the
 *  member's other Google calendars, if they have the month show them, have no hue. */
export function monthFacts(view: HouseholdView, clock: Clock, month: string): MonthWeek[] {
  const weeks = weeksOf(month);
  const [first, last] = [weeks[0]?.[0] ?? month, weeks.at(-1)?.at(-1) ?? month];
  const dates = datesBetween(view, clock, first, last);
  const events = otherEventsInMonth(view, clock, first, last);
  const long = [...dates, ...events].filter(({ place }) => place === "days");
  const named = (date: DatedItem | DatedEvent): Named => {
    if (!("item" in date)) {
      return {
        place: date.id,
        name: date.title,
        hue: null,
        isDone: false,
        isToCome: false,
        overAt: overAt(date.shown),
      };
    }
    const { item, occurrence, tick, isToCome } = date;
    return {
      place: placeOf(item.id, occurrence),
      name: item.title,
      hue: hueOf(view, item.spaceId),
      isDone: tick !== null,
      isToCome,
      overAt: whenOver(date),
    };
  };
  return weeks.map((week) => {
    const lanes = lanesIn<DatedItem | DatedEvent>(week, long);
    const bars = lanes.map(({ date, ...lane }) => ({ ...named(date), ...lane }));
    const days = week.map((day, index) => {
      const { hours, names, tasks } = holdsOn(dates, day);
      const others = holdsOn(events, day);
      const alone = [...names, ...others.names].filter(({ place }) => place === "name");
      const timed = [...hours, ...others.hours].sort(byTime);
      return {
        day,
        isInMonth: day.slice(0, 7) === month.slice(0, 7),
        lanes: lanesOver(index, bars),
        names: [
          ...alone.map((date) => ({ ...named(date), hasTime: false })),
          ...timed.map((date) => ({ ...named(date), hasTime: true })),
        ],
        toDo: tasks.filter(({ tick }) => tick === null).length,
      };
    });
    return { days, bars };
  });
}
