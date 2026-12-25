import { addDays } from "../dates";
import type { OtherCalendar, OtherEvent } from "../gen/foyer/documents/v1/google_calendar_pb";
import type { DatedItem } from "./days";
import { dayOf, lastDayOf, timeOf } from "./item";
import { shownIn } from "./time-zone";

/** An event from another of the member's Google calendars, where a calendar has it. */
export type DatedEvent = Pick<DatedItem, "when" | "shown" | "first" | "last" | "place"> & {
  id: string;
  title: string;
  /** The calendar it's in, as Google names it. */
  calendar: string;
};

/** The events from a member's other Google calendars from a day to another, in the order they
 *  start, as a clock in a time zone shows them. */
export function otherEventsBetween(
  events: Iterable<OtherEvent>,
  calendars: Iterable<OtherCalendar>,
  { from, to, timeZone }: { from: string; to: string; timeZone: string },
): DatedEvent[] {
  const [earliest, latest] = [addDays(from, -zoneReach), addDays(to, zoneReach)];
  const names = new Map([...calendars].map(({ id, name }) => [id, name]));
  const found: DatedEvent[] = [];
  for (const { id, calendarId, title, when } of events) {
    const calendar = names.get(calendarId);
    if (calendar === undefined || !when) continue;
    if (dayOf(when.starts) > latest || lastDayOf(when) < earliest) continue;
    const shown = shownIn(when, timeZone);
    const [first, last] = [dayOf(shown.starts), lastDayOf(shown)];
    if (first > to || last < from) continue;
    const place = first !== last ? "days" : timeOf(shown.starts) !== "" ? "hour" : "name";
    found.push({ id, title, calendar, when, shown, first, last, place });
  }
  return found.sort(
    (one, other) => compare(one.shown.starts, other.shown.starts) || compare(one.id, other.id),
  );
}

const zoneReach = 2;

function compare(one: string, other: string): number {
  return one < other ? -1 : one > other ? 1 : 0;
}
