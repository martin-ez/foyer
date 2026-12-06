import { App } from "@foyer/shared/gen/foyer/calendar/v1/calendar_pb";
import { type Calendars, describeConnectingError, deviceTimeZone } from "./google-calendar";

const errorParameter = "google-calendar-error";
const addressKey = "foyer.address-before-connecting";

/** Leaves the web app for Google, which returns to the app's first page once the backend has kept
 *  the access, remembering in the tab which view it left from. The page is replaced, so this never
 *  resolves. */
export async function connectGoogleCalendar(calendars: Calendars): Promise<string | undefined> {
  const { address } = await calendars.startConnecting({
    app: App.WEB,
    timeZone: deviceTimeZone(),
  });
  try {
    window.sessionStorage.setItem(addressKey, window.location.pathname);
  } catch {
    // Without the tab's storage, coming back opens Today.
  }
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
  } catch {
    // Nothing was kept.
  }
}

/** Why connecting just returned to the web app without connecting, if it did. Reading it removes
 *  it from the address, so it's reported once. */
export function problemFromConnecting(): string | undefined {
  const address = new URL(window.location.href);
  const error = address.searchParams.get(errorParameter);
  if (!error) return undefined;
  address.searchParams.delete(errorParameter);
  window.history.replaceState(window.history.state, "", address);
  return describeConnectingError(error);
}
