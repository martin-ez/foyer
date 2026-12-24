import {
  addDays,
  type DatedItem,
  dayOf,
  lastDayOf,
  shownIn,
  timeOf,
} from "@foyer/shared/documents";
import { whenWords } from "../household/date-words";
import type { Clock, HouseholdView } from "../household/view";

/** An event from another of the member's Google calendars, where a calendar has it. */
export type DatedEvent = Pick<DatedItem, "when" | "shown" | "first" | "last" | "place"> & {
  id: string;
  title: string;
  /** The calendar it's in, as Google names it. */
  calendar: string;
};

/** What a day of the calendar shows of an event from another of the member's Google calendars: its
 *  name, the whole of it in words, for screen readers, and what its card says. */
export type EventFacts = {
  place: string;
  name: string;
  spoken: string;
  when: string;
  /** The calendar it's from, such as "Ana’s work calendar", and the name Google has for that. */
  calendar: string;
  from: string;
  /** The address that opens Google Calendar on the day it starts. */
  address: string;
};

/** The events from the member's other Google calendars from a day to another, in the order they
 *  start. */
export function otherEventsBetween(
  { rows }: HouseholdView,
  { timeZone }: Clock,
  from: string,
  to: string,
): DatedEvent[] {
  const [earliest, latest] = [addDays(from, -zoneReach), addDays(to, zoneReach)];
  const events: DatedEvent[] = [];
  for (const { id, calendarId, title, when } of rows.otherEvent.values()) {
    const calendar = rows.otherCalendar.get(calendarId)?.name;
    if (calendar === undefined || !when) continue;
    if (dayOf(when.starts) > latest || lastDayOf(when) < earliest) continue;
    const shown = shownIn(when, timeZone);
    const [first, last] = [dayOf(shown.starts), lastDayOf(shown)];
    if (first > to || last < from) continue;
    const place = first !== last ? "days" : timeOf(shown.starts) !== "" ? "hour" : "name";
    events.push({ id, title, calendar, when, shown, first, last, place });
  }
  return events.sort(
    (one, other) => compare(one.shown.starts, other.shown.starts) || compare(one.id, other.id),
  );
}

/** Those events as a month shows them: none, unless the member has it show them. */
export function otherEventsInMonth(
  view: HouseholdView,
  clock: Clock,
  from: string,
  to: string,
): DatedEvent[] {
  return view.showsOthersInMonth ? otherEventsBetween(view, clock, from, to) : [];
}

/** What the card of an event says, by its id, or null once it's gone. */
export function eventCardOf(view: HouseholdView, clock: Clock, id: string): EventFacts | null {
  const when = view.rows.otherEvent.get(id)?.when;
  if (!when) return null;
  const events = otherEventsBetween(view, clock, dayOf(when.starts), lastDayOf(when));
  const event = events.find((each) => each.id === id);
  return event ? eventFacts(event, "", clock) : null;
}

/** What a day shows of an event, which `says` when it is that day. */
export function eventFacts(event: DatedEvent, says: string, clock: Clock): EventFacts {
  const { id, title, when, shown, first } = event;
  const calendar = calendarWords(event.calendar);
  return {
    place: id,
    name: title,
    spoken: [title || "No name", says, `from ${calendar}`].filter(Boolean).join(", "),
    when: `${whenWords(when, clock, true)}${timeOf(shown.starts) === "" ? ", all day" : ""}`,
    calendar,
    from: event.calendar,
    address: `${googleCalendar}/r/day/${first.split("-").map(Number).join("/")}`,
  };
}

const googleCalendar = "https://calendar.google.com/calendar";

const zoneReach = 2;

function calendarWords(name: string): string {
  return /calendar$|@/i.test(name) ? name : `${name} calendar`;
}

function compare(one: string, other: string): number {
  return one < other ? -1 : one > other ? 1 : 0;
}
