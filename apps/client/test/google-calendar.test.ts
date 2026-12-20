import { App, GoogleConnectionState } from "@foyer/shared/gen/foyer/calendar/v1/calendar_pb";
import { CalendarState, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { afterEach, describe, expect, it, vi } from "vitest";
import { addressBeforeConnecting } from "../src/calendar/address-before-connecting.web";
import { connectGoogleCalendar as connectOnIPad } from "../src/calendar/connect-google";
import { connectGoogleCalendar, problemFromConnecting } from "../src/calendar/connect-google.web";
import {
  describeConnection,
  describeSpaceCalendar,
  needsReconnecting,
  problemReturnedTo,
  shareReminder,
} from "../src/calendar/google-calendar";

vi.mock("expo-router", () => ({ router: { setParams: vi.fn() } }));
vi.mock(
  "../src/calendar/address-before-connecting",
  () => import("../src/calendar/address-before-connecting.web"),
);
vi.mock("expo-web-browser", () => ({
  openAuthSessionAsync: vi.fn(async () => ({ type: "success", url: "foyer://google-calendar" })),
}));

const me = "019a8f4e-5c00-7000-8000-000000000001";
const housemate = "019a8f4e-5c00-7000-8000-000000000002";
const members = [
  { id: me, name: "Alex" },
  { id: housemate, name: "Sam" },
] as never;

function space(
  kind: SpaceKind,
  calendar: { calendarState?: CalendarState; calendarMemberId?: string } = {},
) {
  return {
    id: "019a8f4e-5c00-7000-8000-0000000000a2",
    kind,
    ownerId: "",
    name: "Groceries",
    calendarMemberId: "",
    calendarState: CalendarState.NONE,
    ...calendar,
  } as never;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("describeConnection", () => {
  it.each([
    [null, "Not connected"],
    [GoogleConnectionState.CONNECTED, "Connected"],
    [
      GoogleConnectionState.NEEDS_RECONNECTING,
      "Needs reconnecting. Google stopped accepting Foyer's access.",
    ],
  ])("says where a connection in state %s stands", (state, line) => {
    const connection = state === null ? null : ({ memberId: me, state } as never);
    expect(describeConnection(connection)).toBe(line);
  });
});

describe("needsReconnecting", () => {
  it.each([
    [null, false],
    [GoogleConnectionState.CONNECTED, false],
    [GoogleConnectionState.NEEDS_RECONNECTING, true],
  ])("says whether a connection in state %s needs reconnecting", (state, needs) => {
    const connection = state === null ? null : ({ memberId: me, state } as never);
    expect(needsReconnecting(connection)).toBe(needs);
  });
});

describe("describeSpaceCalendar", () => {
  it("says nothing of the Inbox or the Budget, which never have a calendar", () => {
    expect(describeSpaceCalendar(space(SpaceKind.INBOX), me, members)).toBeNull();
    expect(describeSpaceCalendar(space(SpaceKind.BUDGET), me, members)).toBeNull();
  });

  it("says whose Google account holds a calendar", () => {
    const mine = space(SpaceKind.SHARED, {
      calendarState: CalendarState.SYNCING,
      calendarMemberId: me,
    });
    const sams = space(SpaceKind.SHARED, {
      calendarState: CalendarState.SYNCING,
      calendarMemberId: housemate,
    });

    expect(describeSpaceCalendar(mine, me, members)).toBe("Calendar in your Google account");
    expect(describeSpaceCalendar(sams, me, members)).toBe("Calendar in Sam's Google account");
  });

  it("says whose access needs reconnecting when a calendar is paused", () => {
    const mine = space(SpaceKind.PERSONAL, {
      calendarState: CalendarState.PAUSED,
      calendarMemberId: me,
    });
    const sams = space(SpaceKind.SHARED, {
      calendarState: CalendarState.PAUSED,
      calendarMemberId: housemate,
    });

    expect(describeSpaceCalendar(mine, me, members)).toBe(
      "Calendar paused until you reconnect Google Calendar",
    );
    expect(describeSpaceCalendar(sams, me, members)).toBe(
      "Calendar paused until Sam reconnects Google Calendar",
    );
  });

  it("says when a space has no calendar yet", () => {
    expect(describeSpaceCalendar(space(SpaceKind.PERSONAL), me, members)).toBe(
      "No Google calendar yet",
    );
  });
});

describe("shareReminder", () => {
  it("reminds the member who holds a shared space's calendar to share it with the household", () => {
    const held = space(SpaceKind.SHARED, {
      calendarState: CalendarState.SYNCING,
      calendarMemberId: me,
    });

    expect(shareReminder(held, me)).toBe(
      "Share “Foyer · Groceries” with the household in Google Calendar's settings.",
    );
    expect(shareReminder(held, housemate)).toBeNull();
  });

  it("doesn't remind anyone of a personal space, or a space without a calendar", () => {
    const personal = space(SpaceKind.PERSONAL, {
      calendarState: CalendarState.SYNCING,
      calendarMemberId: me,
    });

    expect(shareReminder(personal, me)).toBeNull();
    expect(shareReminder(space(SpaceKind.SHARED), me)).toBeNull();
  });
});

describe("problemReturnedTo", () => {
  it.each([
    [
      "other-account",
      "That isn't the Google account you sign in with. Connect Google Calendar with that one.",
    ],
    ["no-access", "Foyer needs access to the calendars it creates. Connect again and allow it."],
    ["failed", "Connecting Google Calendar didn't work. Try again."],
  ])("says why connecting returned to the iPad app with the error %s", (error, problem) => {
    expect(problemReturnedTo(`foyer://google-calendar?error=${error}`)).toBe(problem);
  });

  it("has nothing to say once it connected", () => {
    expect(problemReturnedTo("foyer://google-calendar")).toBeUndefined();
  });
});

function openWebAppAt(address: string) {
  const kept = new Map<string, string>();
  const browser = {
    location: Object.assign(new URL(address), { assign: vi.fn() }),
    sessionStorage: {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => kept.set(key, value),
    },
  };
  vi.stubGlobal("window", browser);
  return browser;
}

describe("connectGoogleCalendar on the iPad", () => {
  it("asks the backend where to connect, for the iPad, with the member's other calendars when they choose", async () => {
    const startConnecting = vi.fn(async () => ({
      address: "http://localhost:8787/auth/dev/google",
    }));

    await connectOnIPad({ startConnecting } as never, true);

    expect(startConnecting).toHaveBeenCalledWith({
      app: App.IPAD,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      otherCalendars: true,
    });
  });
});

describe("connectGoogleCalendar on the web", () => {
  it("asks the backend where to connect, for the web app in the device's time zone, and goes there", async () => {
    const browser = openWebAppAt("http://localhost:8787/calendar");
    const address = "http://localhost:8787/auth/dev/google?state=calendar.x";
    const startConnecting = vi.fn(async () => ({ address }));

    void connectGoogleCalendar({ startConnecting } as never);

    await vi.waitFor(() => expect(browser.location.assign).toHaveBeenCalledWith(address));
    expect(startConnecting).toHaveBeenCalledWith({
      app: App.WEB,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      otherCalendars: false,
    });
  });

  it("remembers the view it left, to come back to it from Google", async () => {
    const browser = openWebAppAt("http://localhost:8787/spaces/019a8f4e?page=2");
    const startConnecting = vi.fn(async () => ({
      address: "http://localhost:8787/auth/dev/google",
    }));

    void connectGoogleCalendar({ startConnecting } as never);

    await vi.waitFor(() => expect(browser.location.assign).toHaveBeenCalled());
    expect(addressBeforeConnecting()).toBe("/spaces/019a8f4e?page=2");
  });

  it("asks to see the member's other calendars too when they choose to show them", async () => {
    openWebAppAt("http://localhost:8787/calendar");
    const address = "http://localhost:8787/auth/dev/google?state=calendar.x";
    const startConnecting = vi.fn(async () => ({ address }));

    void connectGoogleCalendar({ startConnecting } as never, true);

    await vi.waitFor(() =>
      expect(startConnecting).toHaveBeenCalledWith(
        expect.objectContaining({ otherCalendars: true }),
      ),
    );
  });

  it("fails when the backend refuses to start connecting", async () => {
    const browser = openWebAppAt("http://localhost:8787/calendar");
    const startConnecting = vi.fn(async () => {
      throw new Error("Google isn't set up");
    });

    await expect(connectGoogleCalendar({ startConnecting } as never)).rejects.toThrow(
      "Google isn't set up",
    );
    expect(browser.location.assign).not.toHaveBeenCalled();
  });
});

describe("problemFromConnecting on the web", () => {
  it("says why connecting returned without connecting", () => {
    openWebAppAt("http://localhost:8787/calendar?span=week&google-calendar-error=other-account");

    expect(problemFromConnecting()).toBe(
      "That isn't the Google account you sign in with. Connect Google Calendar with that one.",
    );
  });

  it("has nothing to say when connecting returned without a problem", () => {
    openWebAppAt("http://localhost:8787/calendar?span=week");

    expect(problemFromConnecting()).toBeUndefined();
  });
});
