import { App } from "@foyer/shared/gen/foyer/calendar/v1/calendar_pb";
import { router } from "expo-router";
import { keepAddressBeforeConnecting } from "./address-before-connecting";
import { type Calendars, describeConnectingError, deviceTimeZone } from "./google-calendar";

const errorParameter = "google-calendar-error";

/** Leaves the web app for Google, which returns to the app's first page once the backend has kept
 *  the access, remembering in the tab the view it left; `otherCalendars` also asks to read the
 *  member's other calendars. The page is replaced, so this never resolves. */
export async function connectGoogleCalendar(
  calendars: Calendars,
  otherCalendars = false,
): Promise<string | undefined> {
  const { address } = await calendars.startConnecting({
    app: App.WEB,
    timeZone: deviceTimeZone(),
    otherCalendars,
  });
  keepAddressBeforeConnecting();
  window.location.assign(address);
  return new Promise(() => {});
}

/** Why connecting just returned to the web app without connecting, if it did. Reading it removes
 *  it from the address, so it's reported once. */
export function problemFromConnecting(): string | undefined {
  const error = new URL(window.location.href).searchParams.get(errorParameter);
  if (!error) return undefined;
  router.setParams({ [errorParameter]: undefined });
  return describeConnectingError(error);
}
