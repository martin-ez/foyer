import {
  type DatedEvent,
  dayOf,
  otherEventsBetween as eventsBetween,
  lastDayOf,
  overAt,
  timeOf,
} from "@foyer/shared";
import { whenWords } from "../household/date-words";
import type { Clock, HouseholdView } from "../household/view";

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
  /** The moment it's over, as the clock here shows it. */
  overAt: string;
};

/** The events from the member's other Google calendars from a day to another, in the order they
 *  start. */
export function otherEventsBetween(
  { rows }: HouseholdView,
  { timeZone }: Clock,
  from: string,
  to: string,
): DatedEvent[] {
  const [events, calendars] = [rows.otherEvent.values(), rows.otherCalendar.values()];
  return eventsBetween(events, calendars, { from, to, timeZone });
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
    overAt: overAt(shown),
  };
}

const googleCalendar = "https://calendar.google.com/calendar";

function calendarWords(name: string): string {
  return /calendar$|@/i.test(name) ? name : `${name} calendar`;
}
