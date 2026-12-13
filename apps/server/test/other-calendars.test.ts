import { reset, runInDurableObject } from "cloudflare:test";
import { timestampMs } from "@bufbuild/protobuf/wkt";
import { Code, ConnectError } from "@connectrpc/connect";
import type { OtherCalendar, OtherEvent } from "@foyer/shared/gen/foyer/calendar/v1/calendar_pb";
import { type Row, RowKind } from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeGoogle } from "../src/fake-google";
import { theHousehold } from "../src/household";
import { calendars, connectGoogle, work } from "./calendar-helpers";
import { Device, signIn } from "./sync-device";

const alex = "member@example.com";
const sam = "housemate@example.com";
const alexsAccount = `dev:${alex}`;
const samsAccount = `dev:${sam}`;
const listScope = "https://www.googleapis.com/auth/calendar.calendarlist.readonly";
const eventsScope = "https://www.googleapis.com/auth/calendar.events.readonly";
const foyersScope = "https://www.googleapis.com/auth/calendar.app.created";
const readAllScope = "https://www.googleapis.com/auth/calendar.readonly";
const minute = 60_000;

const devices: Device[] = [];

afterEach(async () => {
  for (const device of devices.splice(0)) device.close();
  vi.useRealTimers();
  fakeGoogle.reset();
  await reset();
});

type Member = { memberId: string; token: string; device: Device };

async function member(email: string): Promise<Member> {
  const { memberId, token } = await signIn(email);
  const device = await Device.connect(token);
  devices.push(device);
  await device.welcome();
  return { memberId, token, device };
}

/** Signs a member in and connects their Google account, letting Foyer read their other calendars,
 *  with Foyer's own calendars made. */
async function readingMember(email: string): Promise<Member> {
  const signedIn = await member(email);
  await connectGoogle(signedIn.token, { otherCalendars: true });
  await work();
  return signedIn;
}

async function received(device: Device): Promise<Row[]> {
  return (await device.catchUp()).flatMap(({ rows }) => rows);
}

/** The other calendars and events a device holds once it has caught up. */
async function heldBy(device: Device) {
  const otherCalendars = new Map<string, OtherCalendar>();
  const otherEvents = new Map<string, OtherEvent>();
  for (const { row } of await received(device)) {
    if (row.case === "otherCalendar") otherCalendars.set(row.value.id, row.value);
    if (row.case === "otherEvent") otherEvents.set(row.value.id, row.value);
    if (row.case === "deleted" && row.value.kind === RowKind.OTHER_CALENDAR) {
      otherCalendars.delete(row.value.id);
    }
    if (row.case === "deleted" && row.value.kind === RowKind.OTHER_EVENT) {
      otherEvents.delete(row.value.id);
    }
  }
  return { otherCalendars, otherEvents: [...otherEvents.values()] };
}

function titles(events: OtherEvent[]): string[] {
  return events.map(({ title }) => title).sort();
}

async function refusal(calling: Promise<unknown>): Promise<Code | undefined> {
  return calling.then(
    () => undefined,
    (error) => ConnectError.from(error).code,
  );
}

function soon(days: number, hour: number): string {
  const day = new Date(Date.now() + days * 24 * 60 * minute);
  day.setUTCHours(hour, 0, 0, 0);
  return day.toISOString();
}

function dayIn(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * minute).toISOString().slice(0, 10);
}

describe("asking to read a member's other calendars", () => {
  it("asks Google for them only when the member wants to, adding to the access they gave", async () => {
    const { token } = await member(alex);

    const plain = new URL((await calendars(token).startConnecting()).address);
    const others = new URL(
      (await calendars(token).startConnecting(undefined, undefined, true)).address,
    );

    expect(plain.searchParams.get("scope")).not.toContain(eventsScope);
    expect(plain.searchParams.get("include_granted_scopes")).toBe("true");
    expect(others.searchParams.get("scope")?.split(" ")).toEqual(
      expect.arrayContaining([listScope, eventsScope]),
    );
    expect(others.searchParams.get("include_granted_scopes")).toBe("true");
  });

  it("refuses to list them until the member lets Foyer read them", async () => {
    const { token } = await member(alex);
    expect(await refusal(calendars(token).listGoogleCalendars())).toBe(Code.FailedPrecondition);

    await connectGoogle(token);
    expect(await refusal(calendars(token).listGoogleCalendars())).toBe(Code.FailedPrecondition);

    await connectGoogle(token, { otherCalendars: true });
    expect((await calendars(token).listGoogleCalendars()).calendars).toEqual([]);
  });

  it("takes Google's access to read every calendar as letting Foyer read them", async () => {
    const { token } = await member(alex);

    await connectGoogle(token, { scope: `openid ${foyersScope} ${readAllScope}` });

    expect((await calendars(token).listGoogleCalendars()).calendars).toEqual([]);
  });

  it("needs someone signed in", async () => {
    expect(await refusal(calendars().listGoogleCalendars())).toBe(Code.Unauthenticated);
    expect(await refusal(calendars().showGoogleCalendar("anything"))).toBe(Code.Unauthenticated);
  });
});

describe("listing a member's Google calendars", () => {
  it("lists those in their account but Foyer's own, and says which they only see as busy", async () => {
    const { token } = await readingMember(alex);
    expect(fakeGoogle.calendarsOf(alexsAccount).length).toBeGreaterThan(0);
    const work = fakeGoogle.addOtherCalendar(alexsAccount, "Work");
    const club = fakeGoogle.addOtherCalendar(alexsAccount, "Club", { busyOnly: true });
    fakeGoogle.addOtherCalendar(samsAccount, "Sam's work");

    const { calendars: listed } = await calendars(token).listGoogleCalendars();

    expect(
      listed.map(({ googleCalendarId, name, busyOnly, otherCalendarId }) => ({
        googleCalendarId,
        name,
        busyOnly,
        otherCalendarId,
      })),
    ).toEqual([
      { googleCalendarId: work, name: "Work", busyOnly: false, otherCalendarId: "" },
      { googleCalendarId: club, name: "Club", busyOnly: true, otherCalendarId: "" },
    ]);
  });

  it("lists them by the names Google has now, renaming those shown", async () => {
    const { token, device } = await readingMember(alex);
    const google = fakeGoogle.addOtherCalendar(alexsAccount, "Work");
    await calendars(token).showGoogleCalendar(google);
    await work();
    await heldBy(device);
    const renamed = fakeGoogle.calendars.get(google);
    if (renamed) renamed.name = "Day job";

    const { calendars: listed } = await calendars(token).listGoogleCalendars();

    expect(listed.map(({ name }) => name)).toEqual(["Day job"]);
    expect([...(await heldBy(device)).otherCalendars.values()].map(({ name }) => name)).toEqual([
      "Day job",
    ]);
  });

  it("says Google can't be reached when it can't list or show them", async () => {
    const { token } = await readingMember(alex);
    const google = fakeGoogle.addOtherCalendar(alexsAccount, "Work");
    fakeGoogle.down = true;

    expect(await refusal(calendars(token).listGoogleCalendars())).toBe(Code.Unavailable);
    expect(await refusal(calendars(token).showGoogleCalendar(google))).toBe(Code.Unavailable);
  });
});

describe("showing an other calendar", () => {
  it("paints its events for the member alone, each occurrence of a repeating one on its own", async () => {
    const alexs = await readingMember(alex);
    const sams = await member(sam);
    const google = fakeGoogle.addOtherCalendar(alexsAccount, "Work");
    fakeGoogle.addEvent(google, {
      summary: "Standup",
      start: { dateTime: soon(1, 9) },
      end: { dateTime: soon(1, 10) },
    });
    fakeGoogle.addEvent(google, {
      summary: "Conference",
      start: { date: dayIn(3) },
      end: { date: dayIn(5) },
    });
    fakeGoogle.addEvent(google, {
      summary: "Gym",
      start: { dateTime: soon(2, 18), timeZone: "UTC" },
      end: { dateTime: soon(2, 19), timeZone: "UTC" },
      recurrence: ["RRULE:FREQ=WEEKLY;COUNT=3"],
    });

    const { otherCalendarId } = await calendars(alexs.token).showGoogleCalendar(google);
    await work();

    const held = await heldBy(alexs.device);
    expect([...held.otherCalendars.values()].map(({ id, name }) => ({ id, name }))).toEqual([
      { id: otherCalendarId, name: "Work" },
    ]);
    expect(titles(held.otherEvents)).toEqual(["Conference", "Gym", "Gym", "Gym", "Standup"]);
    expect(held.otherEvents.every(({ calendarId }) => calendarId === otherCalendarId)).toBe(true);
    const standup = held.otherEvents.find(({ title }) => title === "Standup");
    expect(standup?.startsAt && timestampMs(standup.startsAt)).toBe(Date.parse(soon(1, 9)));
    expect(standup?.endsAt && timestampMs(standup.endsAt)).toBe(Date.parse(soon(1, 10)));
    const conference = held.otherEvents.find(({ title }) => title === "Conference");
    expect([conference?.startsOn, conference?.endsOn]).toEqual([dayIn(3), dayIn(4)]);

    const samHeld = await heldBy(sams.device);
    expect(samHeld.otherCalendars.size).toBe(0);
    expect(samHeld.otherEvents).toEqual([]);
    expect((await calendars(alexs.token).listGoogleCalendars()).calendars[0]?.otherCalendarId).toBe(
      otherCalendarId,
    );
  });

  it("sends a calendar's events to the member's devices as they're read", async () => {
    const { token, device } = await readingMember(alex);
    const google = fakeGoogle.addOtherCalendar(alexsAccount, "Work");
    fakeGoogle.addEvent(google, {
      summary: "Standup",
      start: { dateTime: soon(1, 9) },
      end: { dateTime: soon(1, 10) },
    });
    await device.updates();

    await calendars(token).showGoogleCalendar(google);
    await work();

    const rows = await device.updates();
    expect(rows.filter(({ row }) => row.case === "otherCalendar")).toHaveLength(1);
    expect(rows.flatMap(({ row }) => (row.case === "otherEvent" ? [row.value.title] : []))).toEqual(
      ["Standup"],
    );
  });

  it("leaves out the events the member declined", async () => {
    const { token, device } = await readingMember(alex);
    const google = fakeGoogle.addOtherCalendar(alexsAccount, "Work");
    fakeGoogle.addEvent(google, {
      summary: "Offsite",
      start: { dateTime: soon(1, 9) },
      end: { dateTime: soon(1, 17) },
      attendees: [{ self: true, responseStatus: "declined" }],
    });
    fakeGoogle.addEvent(google, {
      summary: "Review",
      start: { dateTime: soon(2, 9) },
      end: { dateTime: soon(2, 10) },
      attendees: [{ self: true, responseStatus: "accepted" }, { responseStatus: "declined" }],
    });

    await calendars(token).showGoogleCalendar(google);
    await work();

    expect(titles((await heldBy(device)).otherEvents)).toEqual(["Review"]);
  });

  it("titles what the member only sees when they're busy as busy", async () => {
    const { token, device } = await readingMember(alex);
    const club = fakeGoogle.addOtherCalendar(alexsAccount, "Club", { busyOnly: true });
    fakeGoogle.addEvent(club, {
      summary: "Training",
      start: { dateTime: soon(1, 18) },
      end: { dateTime: soon(1, 19) },
    });

    await calendars(token).showGoogleCalendar(club);
    await work();

    expect(titles((await heldBy(device)).otherEvents)).toEqual(["Busy"]);
  });

  it("refuses Foyer's own calendars, and calendars that aren't the member's", async () => {
    const { token } = await readingMember(alex);
    const [foyers] = [...fakeGoogle.calendars].find(([, each]) => each.madeByFoyer) ?? [];
    const sams = fakeGoogle.addOtherCalendar(samsAccount, "Sam's work");

    expect(await refusal(calendars(token).showGoogleCalendar(foyers ?? ""))).toBe(Code.NotFound);
    expect(await refusal(calendars(token).showGoogleCalendar(sams))).toBe(Code.NotFound);
    expect(await refusal(calendars(token).showGoogleCalendar("nothing"))).toBe(Code.NotFound);
  });

  it("shows a calendar once, however often it's asked", async () => {
    const { token, device } = await readingMember(alex);
    const google = fakeGoogle.addOtherCalendar(alexsAccount, "Work");

    const first = await calendars(token).showGoogleCalendar(google);
    const second = await calendars(token).showGoogleCalendar(google);

    expect(second.otherCalendarId).toBe(first.otherCalendarId);
    expect((await heldBy(device)).otherCalendars.size).toBe(1);
  });
});

describe("keeping an other calendar in step", () => {
  it("reads it again every 5 minutes while a device is connected, keeping each event's id", async () => {
    const { token, device } = await readingMember(alex);
    const google = fakeGoogle.addOtherCalendar(alexsAccount, "Work");
    const standup = fakeGoogle.addEvent(google, {
      summary: "Standup",
      start: { dateTime: soon(1, 9) },
      end: { dateTime: soon(1, 10) },
    });
    const lunch = fakeGoogle.addEvent(google, {
      summary: "Lunch",
      start: { dateTime: soon(1, 12) },
      end: { dateTime: soon(1, 13) },
    });
    await calendars(token).showGoogleCalendar(google);
    await work();
    const before = await heldBy(device);

    fakeGoogle.changeEvent(google, standup.id, { summary: "Planning" });
    fakeGoogle.removeEvent(google, lunch.id);
    fakeGoogle.addEvent(google, {
      summary: "Review",
      start: { dateTime: soon(2, 15) },
      end: { dateTime: soon(2, 16) },
    });
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 2 * minute });
    await work();
    expect(titles((await heldBy(device)).otherEvents)).toEqual(["Lunch", "Standup"]);

    vi.setSystemTime(Date.now() + 4 * minute);
    await work();

    const after = await heldBy(device);
    expect(titles(after.otherEvents)).toEqual(["Planning", "Review"]);
    const planning = after.otherEvents.find(({ title }) => title === "Planning");
    expect(planning?.id).toBe(before.otherEvents.find(({ title }) => title === "Standup")?.id);
  });

  it("reads it every hour while no device is connected", async () => {
    const { token, device } = await readingMember(alex);
    const google = fakeGoogle.addOtherCalendar(alexsAccount, "Work");
    await calendars(token).showGoogleCalendar(google);
    await work();
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() });
    const asked: string[] = [];
    const answer = fakeGoogle.answer.bind(fakeGoogle);
    vi.spyOn(fakeGoogle, "answer").mockImplementation((request) => {
      asked.push(new URL(request.url).pathname);
      return answer(request);
    });
    const reads = () => asked.filter((path) => path.includes(encodeURIComponent(google))).length;
    device.close();
    devices.splice(0);
    await vi.waitFor(async () =>
      expect(await runInDurableObject(theHousehold(), (_, state) => state.getWebSockets())).toEqual(
        [],
      ),
    );

    vi.advanceTimersByTime(59 * minute);
    await work();
    const tooSoon = reads();
    vi.advanceTimersByTime(minute);
    await work();

    expect(tooSoon).toBe(0);
    expect(reads()).toBe(1);
  });

  it("forgets a calendar Google no longer has", async () => {
    const { token, device } = await readingMember(alex);
    const google = fakeGoogle.addOtherCalendar(alexsAccount, "Work");
    fakeGoogle.addEvent(google, {
      summary: "Standup",
      start: { dateTime: soon(1, 9) },
      end: { dateTime: soon(1, 10) },
    });
    await calendars(token).showGoogleCalendar(google);
    await work();

    fakeGoogle.calendars.delete(google);
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 6 * minute });
    await work();

    const held = await heldBy(device);
    expect(held.otherCalendars.size).toBe(0);
    expect(held.otherEvents).toEqual([]);
  });

  it("keeps the events as last read while Google stops accepting the member's access", async () => {
    const { token, device } = await readingMember(alex);
    const google = fakeGoogle.addOtherCalendar(alexsAccount, "Work");
    fakeGoogle.addEvent(google, {
      summary: "Standup",
      start: { dateTime: soon(1, 9) },
      end: { dateTime: soon(1, 10) },
    });
    await calendars(token).showGoogleCalendar(google);
    await work();

    fakeGoogle.revokeAccessOf(alexsAccount);
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 6 * minute });
    await work();

    expect(titles((await heldBy(device)).otherEvents)).toEqual(["Standup"]);
  });
});

describe("hiding an other calendar", () => {
  it("forgets it and its events", async () => {
    const { token, device } = await readingMember(alex);
    const google = fakeGoogle.addOtherCalendar(alexsAccount, "Work");
    fakeGoogle.addEvent(google, {
      summary: "Standup",
      start: { dateTime: soon(1, 9) },
      end: { dateTime: soon(1, 10) },
    });
    const { otherCalendarId } = await calendars(token).showGoogleCalendar(google);
    await work();

    await calendars(token).hideGoogleCalendar(otherCalendarId);

    const held = await heldBy(device);
    expect(held.otherCalendars.size).toBe(0);
    expect(held.otherEvents).toEqual([]);
    expect((await calendars(token).listGoogleCalendars()).calendars[0]?.otherCalendarId).toBe("");
  });

  it("does nothing to another member's calendar", async () => {
    const alexs = await readingMember(alex);
    const sams = await readingMember(sam);
    const google = fakeGoogle.addOtherCalendar(alexsAccount, "Work");
    const { otherCalendarId } = await calendars(alexs.token).showGoogleCalendar(google);

    await calendars(sams.token).hideGoogleCalendar(otherCalendarId);

    expect((await heldBy(alexs.device)).otherCalendars.size).toBe(1);
  });
});

describe("disconnecting Google", () => {
  it("forgets the member's other calendars and their events", async () => {
    const { token, device } = await readingMember(alex);
    const google = fakeGoogle.addOtherCalendar(alexsAccount, "Work");
    fakeGoogle.addEvent(google, {
      summary: "Standup",
      start: { dateTime: soon(1, 9) },
      end: { dateTime: soon(1, 10) },
    });
    await calendars(token).showGoogleCalendar(google);
    await work();

    await calendars(token).disconnect();

    const held = await heldBy(device);
    expect(held.otherCalendars.size).toBe(0);
    expect(held.otherEvents).toEqual([]);
  });

  it("forgets them when the member connects again without letting Foyer read them", async () => {
    const { token, device } = await readingMember(alex);
    const google = fakeGoogle.addOtherCalendar(alexsAccount, "Work");
    await calendars(token).showGoogleCalendar(google);
    fakeGoogle.revokeAccessOf(alexsAccount);

    await connectGoogle(token);

    expect((await heldBy(device)).otherCalendars.size).toBe(0);
  });

  it("keeps them when the member connects again and still lets Foyer read them", async () => {
    const { token, device } = await readingMember(alex);
    const google = fakeGoogle.addOtherCalendar(alexsAccount, "Work");
    await calendars(token).showGoogleCalendar(google);
    fakeGoogle.revokeAccessOf(alexsAccount);

    await connectGoogle(token, { otherCalendars: true });

    expect((await heldBy(device)).otherCalendars.size).toBe(1);
  });
});
