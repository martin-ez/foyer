import { App } from "@foyer/shared/gen/foyer/calendar/v1/calendar_pb";
import { router } from "expo-router";
import { type Calendars, describeConnectingError, deviceTimeZone } from "./google-calendar";

const errorParameter = "google-calendar-error";
const addressKey = "foyer.address-before-connecting";

/** Leaves the web app for Google, which returns to the app's first page once the backend has kept
 *  the access, remembering in the tab the address of the view it left from. With `otherCalendars`,
 *  it also asks to read the member's other calendars. The page is replaced, so this never
 *  resolves. */
export async function connectGoogleCalendar(
  calendars: Calendars,
  otherCalendars = false,
): Promise<string | undefined> {
  const { address } = await calendars.startConnecting({
    app: App.WEB,
    timeZone: deviceTimeZone(),
    otherCalendars,
  });
  try {
    window.sessionStorage.setItem(addressKey, window.location.pathname + window.location.search);
  } catch {}
  window.location.assign(address);
  return new Promise(() => {});
}

/** The address of the view the tab left from to connect Google Calendar, if it just came back. */
export function addressBeforeConnecting(): string | null {
  try {
    const address = window.sessionStorage.getItem(addressKey);
    return address?.startsWith("/") && !address.startsWith("//") ? address : null;
  } catch {
    return null;
  }
}

/** Forgets the address the tab left from, once it has come back to it. */
export function forgetAddressBeforeConnecting() {
  try {
    window.sessionStorage.removeItem(addressKey);
  } catch {}
}

/** Why connecting just returned to the web app without connecting, if it did. Reading it removes
 *  it from the address, so it's reported once. */
export function problemFromConnecting(): string | undefined {
  const error = new URL(window.location.href).searchParams.get(errorParameter);
  if (!error) return undefined;
  router.setParams({ [errorParameter]: undefined });
  return describeConnectingError(error);
}
