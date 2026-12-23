import { createClient } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import {
  ConnectingApp,
  GoogleCalendarService,
} from "@foyer/shared/gen/foyer/documents/v1/google_calendar_pb";
import { connectingProblem, GoogleCalendar, type GoogleCalendarCalls } from "./google-calendar";

const transport = createConnectTransport({ baseUrl: window.location.origin });
const service = createClient(GoogleCalendarService, transport);

const calls: GoogleCalendarCalls = {
  startConnecting: async (timeZone) =>
    (await service.startConnecting({ app: ConnectingApp.WEB, timeZone })).address,
  turnOff: async () => {
    await service.turnOff({});
  },
  listOtherCalendars: async () => (await service.listOtherCalendars({})).calendars,
  showOtherCalendar: async (googleCalendarId) =>
    (await service.showOtherCalendar({ googleCalendarId })).otherCalendarId,
  hideOtherCalendar: async (otherCalendarId) => {
    await service.hideOtherCalendar({ otherCalendarId });
  },
};

/** Google Calendar, as whoever is signed in on this device turns it on and off. */
export const googleCalendar = new GoogleCalendar(calls, (address) =>
  window.location.assign(address),
);

const error = new URLSearchParams(window.location.search).get("google-calendar-error");
if (error !== null) googleCalendar.problem.set(connectingProblem(error));
window.addEventListener("pageshow", ({ persisted }) => {
  if (persisted) googleCalendar.settled();
});
