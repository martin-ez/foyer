import { env } from "cloudflare:workers";
import { Code, ConnectError, type HandlerContext, type ServiceImpl } from "@connectrpc/connect";
import {
  ConnectingApp as App,
  type GoogleCalendarService,
} from "@foyer/shared/gen/foyer/documents/v1/google_calendar_pb";
import { holdsCopy } from "../../backups";
import { householdOfCall, signedInMember } from "../../signed-in";
import { documentsOf } from "../sync";
import { type ConnectingApp, startConnecting } from "./connecting";
import type { OtherCalendarsProblem } from "./other-calendars";

const apps: Partial<Record<App, ConnectingApp>> = { [App.WEB]: "web", [App.IPAD]: "ipad" };

/** Turns Google Calendar on and off for the member signed in, and shows them their other
 *  calendars. */
export const googleCalendarService: ServiceImpl<typeof GoogleCalendarService> = {
  async startConnecting({ app, timeZone }, context) {
    const { memberId } = await allowedMember(context);
    if (holdsCopy(env)) {
      throw new ConnectError(
        "This preview holds a copy of the household's data, so it doesn't connect to Google.",
        Code.PermissionDenied,
      );
    }
    const returnTo = apps[app];
    if (!returnTo) throw new ConnectError("Say which app is connecting.", Code.InvalidArgument);
    if (!isTimeZone(timeZone)) {
      throw new ConnectError(`“${timeZone}” isn't a time zone Foyer knows.`, Code.InvalidArgument);
    }
    const account = (await householdOfCall(context).googleSubjectOf(memberId)) ?? "";
    const from = { memberId, app: returnTo, timeZone };
    const address = await startConnecting(new URL(context.url), account, from);
    if (address) return { address };
    throw new ConnectError(
      "Google isn't set up on this backend, so Google Calendar can't be turned on.",
      Code.FailedPrecondition,
    );
  },

  async turnOff(_, context) {
    const { store, memberId } = await allowedMember(context);
    await store.turnOffGoogle(memberId);
    return {};
  },

  async listOtherCalendars(_, context) {
    const { store, memberId } = await allowedMember(context);
    const listed = await store.listOtherCalendars(memberId);
    if (typeof listed === "string") throw errorFor(listed);
    return {
      calendars: listed.map(({ id, name, busyOnly, otherCalendarId }) => ({
        googleCalendarId: id,
        name,
        busyOnly,
        otherCalendarId: otherCalendarId ?? "",
      })),
    };
  },

  async showOtherCalendar({ googleCalendarId }, context) {
    const { store, memberId } = await allowedMember(context);
    const shown = await store.showOtherCalendar(memberId, googleCalendarId);
    if (typeof shown === "string") throw errorFor(shown);
    return { otherCalendarId: shown.id };
  },

  async hideOtherCalendar({ otherCalendarId }, context) {
    const { store, memberId } = await allowedMember(context);
    await store.hideOtherCalendar(memberId, otherCalendarId);
    return {};
  },

  async setOthersInMonth({ shown }, context) {
    const { store, memberId } = await allowedMember(context);
    await store.setOthersInMonth(memberId, shown);
    return {};
  },
};

async function allowedMember(context: HandlerContext) {
  const member = await signedInMember(context);
  const store = documentsOf({ headers: context.requestHeader, url: context.url });
  if (await store.allowsGoogleCalendar()) return { store, memberId: member.id };
  throw new ConnectError(
    "Google Calendar can't be turned on for this household yet.",
    Code.FailedPrecondition,
  );
}

function errorFor(problem: OtherCalendarsProblem): ConnectError {
  switch (problem) {
    case "not-allowed":
      return new ConnectError(
        "Foyer may not see your other calendars. Connect again and allow it.",
        Code.PermissionDenied,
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
