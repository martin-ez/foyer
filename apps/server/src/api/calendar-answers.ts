import type { MessageInitShape } from "@bufbuild/protobuf";
import { Code } from "@connectrpc/connect";
import {
  addDays,
  type DatedEvent,
  type DatedItem,
  datesBetween,
  daysIn,
  foldWords,
  holdsOn,
  isIsoDate,
  monthOf,
  onToday,
  otherEventsBetween,
  weekdayOn,
  weekdays,
} from "@foyer/shared";
import {
  type CalendarEntrySchema,
  CalendarRange,
  type CalendarService,
  type GoogleEventSchema,
  GoogleState,
} from "@foyer/shared/gen/foyer/api/v1/calendar_pb";
import { GoogleConnectionState } from "@foyer/shared/gen/foyer/documents/v1/google_calendar_pb";
import type { Listing, OtherCalendarsProblem } from "../google/other-calendars";
import type { MemberView } from "../member-view";
import { type Answers, CallRefusal, type GoogleOfMember } from "./answering";
import { describeDated, describeWhen } from "./describing";

/** How the household answers `CalendarService`. */
export const calendarAnswers: Answers<typeof CalendarService> = {
  getToday(_, { view }) {
    const { today } = view.clock;
    return {
      today,
      items: onToday(view.dated(), view.clock).map((date) => describeDated(view, date)),
      events: eventsBetween(view, today, today).map((event) => describeEvent(view, event)),
    };
  },

  getRange({ range, date }, { view }) {
    const { clock } = view;
    const [from, to] = daysAsked(range, date, clock.today);
    const isMonth = range === CalendarRange.MONTH;
    const leavesOut =
      isMonth && !connectionOf(view)?.othersInMonth && view.read("otherCalendar").length > 0;
    const items = datesBetween(view.dated(), clock, from, to);
    const events = leavesOut ? [] : eventsBetween(view, from, to);
    const entryOf = (date: DatedItem | DatedEvent): MessageInitShape<typeof CalendarEntrySchema> =>
      "item" in date
        ? { entry: { case: "item", value: describeDated(view, date) } }
        : { entry: { case: "event", value: describeEvent(view, date) } };
    const all = [...items, ...events];
    const days = eachDay(from, to).map((day) => {
      const { hours, tasks, names } = holdsOn(all, day);
      const oneDay = names.filter(({ place }) => place !== "days");
      return { day, entries: [...hours.sort(byStart), ...tasks, ...oneDay].map(entryOf) };
    });
    const lasting = all.filter(({ place }) => place === "days").sort(byStart);
    return {
      today: clock.today,
      days,
      lasting: lasting.map(entryOf),
      leavesOutGoogle: leavesOut,
    };
  },

  getGoogle(_, { view }) {
    const connection = connectionOf(view);
    const isOffered = view.read("household")[0]?.googleCalendar ?? false;
    return {
      state: !isOffered
        ? GoogleState.UNAVAILABLE
        : connection
          ? googleStates[connection.state]
          : GoogleState.OFF,
      showing: view
        .read("otherCalendar")
        .map(({ name }) => name)
        .sort((one, other) => one.localeCompare(other)),
      othersInMonth: connection?.othersInMonth ?? false,
    };
  },

  async listOthers(_, { google }) {
    return { calendars: (await calendarsIn(google)).map(describeCalendar) };
  },

  async connectGoogle(_, { google }) {
    const address = await google.addressToConnect();
    if (typeof address === "string") return { address };
    throw new CallRefusal(Code.FailedPrecondition, address.refused);
  },

  async disconnectGoogle(_, { google, view }) {
    refuseUnconnected(view);
    await google.turnOff();
    return {};
  },

  async setOther({ calendar: asked, shown }, { google }) {
    const calendar = calendarCalled(await calendarsIn(google), asked.trim());
    const { id, otherCalendarId } = calendar;
    if (!shown && otherCalendarId !== null) await google.hideCalendar(otherCalendarId);
    if (shown && otherCalendarId === null) {
      const became = await google.showCalendar(id);
      if (typeof became === "string") throw refusalFor(became);
    }
    return { calendar: { ...describeCalendar(calendar), shown } };
  },

  async setOthersInMonth({ shown }, { google, view }) {
    refuseUnconnected(view);
    await google.showInMonth(shown);
    return {};
  },
};

function refuseUnconnected(view: MemberView): void {
  if (connectionOf(view)) return;
  throw new CallRefusal(Code.FailedPrecondition, "Google Calendar isn't connected.");
}

async function calendarsIn(google: GoogleOfMember): Promise<Listing[]> {
  const listed = await google.listCalendars();
  if (typeof listed === "string") throw refusalFor(listed);
  return listed;
}

function calendarCalled(calendars: readonly Listing[], asked: string): Listing {
  if (asked === "") throw new CallRefusal(Code.InvalidArgument, "Say which calendar.");
  const withId = calendars.find(({ id }) => id === asked);
  if (withId) return withId;
  const named = calendars.filter(({ name }) => foldWords(name) === foldWords(asked));
  const [found] = named;
  if (!found) throw refusalFor("not-found");
  if (named.length === 1) return found;
  const ids = named.map(({ id }) => id).join(", ");
  throw new CallRefusal(
    Code.InvalidArgument,
    `${named.length} calendars are called “${found.name}”. Give the id of the one you mean: ${ids}`,
  );
}

function refusalFor(problem: OtherCalendarsProblem): CallRefusal {
  switch (problem) {
    case "not-allowed":
      return new CallRefusal(
        Code.FailedPrecondition,
        "Foyer may not see your other Google calendars. Connect Google Calendar, and let it see them.",
      );
    case "not-found":
      return new CallRefusal(Code.NotFound, "That calendar isn't in your Google account.");
    case "failed":
      return new CallRefusal(Code.Unavailable, "Google didn't answer. Try again in a moment.");
  }
}

function describeCalendar({ id, name, busyOnly, otherCalendarId }: Listing) {
  return { id, name, busyOnly, shown: otherCalendarId !== null };
}

const googleStates: Record<GoogleConnectionState, GoogleState> = {
  [GoogleConnectionState.UNSPECIFIED]: GoogleState.OFF,
  [GoogleConnectionState.CONNECTED]: GoogleState.CONNECTED,
  [GoogleConnectionState.NEEDS_CONNECTING_AGAIN]: GoogleState.NEEDS_CONNECTING_AGAIN,
  [GoogleConnectionState.CALENDAR_REFUSED]: GoogleState.CALENDAR_REFUSED,
};

function connectionOf(view: MemberView) {
  return view.read("googleConnection")[0];
}

function eventsBetween(view: MemberView, from: string, to: string): DatedEvent[] {
  const calendars = view.read("otherCalendar");
  const events = calendars.length === 0 ? [] : view.read("otherEvent");
  return otherEventsBetween(events, calendars, { from, to, timeZone: view.clock.timeZone });
}

function describeEvent(
  view: MemberView,
  { title, calendar, when }: DatedEvent,
): MessageInitShape<typeof GoogleEventSchema> {
  return { title, calendar, when: describeWhen(view, when) };
}

function daysAsked(range: CalendarRange, asked: string, today: string): [string, string] {
  const isMonthAlone = range === CalendarRange.MONTH && /^\d{4}-\d{2}$/.test(asked);
  const date = isMonthAlone ? `${asked}-01` : asked || today;
  if (!isIsoDate(date)) {
    const orMonth = range === CalendarRange.MONTH ? ", or a month, as in 2026-12" : "";
    throw new CallRefusal(
      Code.InvalidArgument,
      `“${asked}” isn't a date. Write a day, as in 2026-12-22${orMonth}.`,
    );
  }
  switch (range) {
    case CalendarRange.DAY:
      return [date, date];
    case CalendarRange.WEEK: {
      const monday = addDays(date, -weekdays.indexOf(weekdayOn(date)));
      return [monday, addDays(monday, 6)];
    }
    case CalendarRange.MONTH: {
      const month = monthOf(date);
      return [`${month}-01`, `${month}-${daysIn(month)}`];
    }
    default:
      throw new CallRefusal(
        Code.InvalidArgument,
        "Say whether to return a day, a week or a month.",
      );
  }
}

function eachDay(from: string, to: string): string[] {
  const days: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
  return days;
}

function byStart(one: { shown: { starts: string } }, other: { shown: { starts: string } }): number {
  return one.shown.starts < other.shown.starts ? -1 : one.shown.starts > other.shown.starts ? 1 : 0;
}
