import { createClient } from "@connectrpc/connect";
import { GoogleCalendarService } from "@foyer/shared/gen/foyer/documents/v1/google_calendar_pb";
import { backendTransport, thisApp } from "../backend";
import { followGoogle, goToGoogle } from "./going-to-google";
import { connectingProblem, GoogleCalendar, type GoogleCalendarCalls } from "./google-calendar";

const service = createClient(GoogleCalendarService, backendTransport());

const calls: GoogleCalendarCalls = {
  startConnecting: async (timeZone) =>
    (await service.startConnecting({ app: thisApp, timeZone })).address,
  turnOff: async () => {
    await service.turnOff({});
  },
  listOtherCalendars: async () => (await service.listOtherCalendars({})).calendars,
  showOtherCalendar: async (googleCalendarId) =>
    (await service.showOtherCalendar({ googleCalendarId })).otherCalendarId,
  hideOtherCalendar: async (otherCalendarId) => {
    await service.hideOtherCalendar({ otherCalendarId });
  },
  setOthersInMonth: async (shown) => {
    await service.setOthersInMonth({ shown });
  },
};

const backFromGoogle = {
  failed: (error: string) => googleCalendar.problem.set(connectingProblem(error)),
  back: () => googleCalendar.settled(),
};

/** Google Calendar, as whoever is signed in on this device turns it on and off. */
export const googleCalendar = new GoogleCalendar(calls, (address) =>
  goToGoogle(address, backFromGoogle),
);

followGoogle(backFromGoogle);
