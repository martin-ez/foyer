import { Code, ConnectError, type ServiceImpl } from "@connectrpc/connect";
import { App, type CalendarService } from "@foyer/shared/gen/foyer/calendar/v1/calendar_pb";
import { type ConnectingApp, startConnecting } from "./connecting";
import type { OtherCalendarsRefusal } from "./other-calendars";
import { householdOfCall, signedInMember } from "./signed-in";

const apps: Partial<Record<App, ConnectingApp>> = { [App.WEB]: "web", [App.IPAD]: "ipad" };

/** Connects members' Google accounts, so the household can make their spaces' calendars, and shows
 *  members their other Google calendars. */
export const calendarService: ServiceImpl<typeof CalendarService> = {
  async startConnecting({ app, timeZone, otherCalendars }, context) {
    const member = await signedInMember(context);
    const returnTo = apps[app];
    if (!returnTo) {
      throw new ConnectError("Say which app is connecting.", Code.InvalidArgument);
    }
    if (!isTimeZone(timeZone)) {
      throw new ConnectError(`“${timeZone}” isn't a time zone Foyer knows.`, Code.InvalidArgument);
    }
    const address = await startConnecting(new URL(context.url), {
      household: householdOfCall(context),
      memberId: member.id,
      app: returnTo,
      timeZone,
      otherCalendars,
    });
    if (!address) {
      throw new ConnectError(
        "Google isn't set up on this backend, so Google Calendar can't be connected.",
        Code.FailedPrecondition,
      );
    }
    return { address };
  },

  async disconnect(_, context) {
    const member = await signedInMember(context);
    await householdOfCall(context).disconnectGoogle(member.id);
    return {};
  },

  async listGoogleCalendars(_, context) {
    const member = await signedInMember(context);
    const listed = await householdOfCall(context).listGoogleCalendars(member.id);
    if (typeof listed === "string") throw refusal(listed);
    return {
      calendars: listed.map((calendar) => ({
        googleCalendarId: calendar.id,
        name: calendar.name,
        busyOnly: calendar.busyOnly,
        otherCalendarId: calendar.otherCalendarId ?? "",
      })),
    };
  },

  async showGoogleCalendar({ googleCalendarId }, context) {
    const member = await signedInMember(context);
    const shown = await householdOfCall(context).showGoogleCalendar(member.id, googleCalendarId);
    if (shown === "not-allowed" || shown === "not-found" || shown === "failed") {
      throw refusal(shown);
    }
    return { otherCalendarId: shown };
  },

  async hideGoogleCalendar({ otherCalendarId }, context) {
    const member = await signedInMember(context);
    await householdOfCall(context).hideGoogleCalendar(member.id, otherCalendarId);
    return {};
  },
};

function refusal(why: OtherCalendarsRefusal): ConnectError {
  switch (why) {
    case "not-allowed":
      return new ConnectError(
        "Foyer may not read your other Google calendars. Connect Google Calendar again and allow it.",
        Code.FailedPrecondition,
      );
    case "not-found":
      return new ConnectError("That calendar isn't in your Google account.", Code.NotFound);
    case "failed":
      return new ConnectError("Google didn't answer. Try again in a moment.", Code.Unavailable);
  }
}

function isTimeZone(name: string): boolean {
  if (name.trim() === "") return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}
