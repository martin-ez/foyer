import { reset } from "cloudflare:test";
import { Code } from "@connectrpc/connect";
import { newId } from "@foyer/shared";
import {
  type CalendarEntry,
  CalendarRange,
  CalendarService,
  GoogleState,
} from "@foyer/shared/gen/foyer/api/v1/calendar_pb";
import { RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeGoogle } from "../../src/fake-google";
import { backendUrl, requestBackend } from "../backend";
import { type ChangeInit, change, Device, itemCreate, makeSpace, theStore } from "../device";
import { Account, allScopes, work } from "../google";
import { type SignedIn, signIn } from "../open-app";
import { programOf, programWithoutKey, refusalOf } from "../programs";

const { DAY, WEEK, MONTH } = CalendarRange;

const tuesday = Date.UTC(2054, 11, 22, 9);

let alex: SignedIn;
let sam: SignedIn;
let alexes: Device;
let home: string;
let presents: string;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: tuesday });
  fakeGoogle.reset();
  alex = await signIn("member@example.com");
  sam = await signIn("housemate@example.com");
  alexes = new Device(alex.memberId);
  await alexes.sync();
  home = await makeSpace(alexes, "Home");
  presents = await makeSpace(alexes, "Presents", false);
});

afterEach(async () => {
  await work();
  vi.useRealTimers();
  await reset();
});

async function make(...changes: ChangeInit[]): Promise<void> {
  expect(await alexes.make(...changes)).toEqual(changes.map(() => null));
}

const dated = (title: string, starts: string, more: Parameters<typeof itemCreate>[2] = {}) =>
  itemCreate(newId(), home, { title, when: { starts }, ...more });

const calendarOf = (member: SignedIn) => programOf(member, CalendarService);

const titlesOf = (entries: CalendarEntry[]) => entries.map(({ entry }) => entry.value?.title);

async function today(member: SignedIn) {
  const { items, events, ...rest } = await (await calendarOf(member)).getToday({});
  return { ...rest, items, titles: items.map(({ title }) => title), events };
}

async function daysOf(member: SignedIn, range: CalendarRange, date = "") {
  const { days, lasting, leavesOutGoogle } = await (await calendarOf(member)).getRange({
    range,
    date,
  });
  const full = days.filter(({ entries }) => entries.length > 0);
  return {
    first: days[0]?.day,
    last: days.at(-1)?.day,
    on: Object.fromEntries(full.map(({ day, entries }) => [day, titlesOf(entries)])),
    lasting: titlesOf(lasting),
    leavesOutGoogle,
  };
}

async function showWorkCalendar(): Promise<void> {
  const account = new Account(alexes);
  const calendarId = fakeGoogle.addOtherCalendar(account.subject, "Work");
  fakeGoogle.addEvent(calendarId, {
    summary: "Review",
    start: { dateTime: "2054-12-22T10:00:00Z" },
    end: { dateTime: "2054-12-22T11:00:00Z" },
  });
  await account.connect();
  await theStore().showOtherCalendar(alex.memberId, calendarId);
  await work();
}

describe("today", () => {
  it("is what the app shows, late tasks first, of what the member sees", async () => {
    await make(
      dated("Dentist", "2054-12-22T12:30"),
      dated("Bins", "2054-12-22", { task: true }),
      dated("Library books", "2054-12-19", { task: true }),
      dated("Tomorrow", "2054-12-23"),
      itemCreate(newId(), presents, { title: "Wrap the ring", when: { starts: "2054-12-22" } }),
    );

    const seenBySam = await today(sam);

    expect(seenBySam.today).toBe("2054-12-22");
    expect(seenBySam.titles).toEqual(["Library books", "Dentist", "Bins"]);
    expect(seenBySam.items.map(({ late }) => late)).toEqual([true, false, false]);
    expect((await today(alex)).titles).toContain("Wrap the ring");
  });

  it("is the day it is in the member's time zone", async () => {
    vi.setSystemTime(Date.UTC(2054, 11, 22, 23, 30));
    await make(dated("Bins", "2054-12-23"));

    expect(await today(sam)).toMatchObject({ today: "2054-12-23", titles: ["Bins"] });
  });

  it("has the member's other Google calendars, and nobody else's", async () => {
    await showWorkCalendar();

    expect((await today(alex)).events).toMatchObject([
      { title: "Review", calendar: "Work", when: { starts: "2054-12-22T11:00" } },
    ]);
    expect((await today(sam)).events).toEqual([]);
  });
});

describe("the calendar", () => {
  it("puts what's at an hour first, then the rest, on each date of what repeats", async () => {
    await make(
      dated("Bins", "2054-12-22", {
        task: true,
        repeat: "FREQ=WEEKLY;BYDAY=TU",
        repeatFrom: RepeatFrom.SCHEDULE,
      }),
      dated("Lunch", "2054-12-22T14:00"),
      dated("Dentist", "2054-12-22T09:00"),
      itemCreate(newId(), home, {
        title: "Ski trip",
        when: { starts: "2054-12-24", ends: "2054-12-27" },
      }),
    );

    expect(await daysOf(sam, DAY)).toMatchObject({
      on: { "2054-12-22": ["Dentist", "Lunch", "Bins"] },
      lasting: [],
    });
    expect(await daysOf(sam, WEEK)).toMatchObject({
      first: "2054-12-21",
      last: "2054-12-27",
      lasting: ["Ski trip"],
    });
    expect(await daysOf(sam, WEEK, "2055-01-01")).toMatchObject({
      first: "2054-12-28",
      on: { "2054-12-29": ["Bins"] },
    });
    expect(await daysOf(sam, MONTH, "2055-01")).toMatchObject({
      first: "2055-01-01",
      last: "2055-01-31",
      on: {
        "2055-01-05": ["Bins"],
        "2055-01-12": ["Bins"],
        "2055-01-19": ["Bins"],
        "2055-01-26": ["Bins"],
      },
    });
  });

  it("leaves out what's private to someone else", async () => {
    await make(
      itemCreate(newId(), presents, { title: "Wrap the ring", when: { starts: "2054-12-22" } }),
    );

    expect((await daysOf(alex, DAY)).on).toEqual({ "2054-12-22": ["Wrap the ring"] });
    expect((await daysOf(sam, MONTH)).on).toEqual({});
  });

  it("keeps other Google calendars out of the month until the member wants them there", async () => {
    await make(dated("Lunch", "2054-12-22T14:00"), dated("Dentist", "2054-12-22T09:00"));
    await showWorkCalendar();

    const day = "2054-12-22";
    expect((await daysOf(alex, WEEK)).on[day]).toEqual(["Dentist", "Review", "Lunch"]);
    expect(await daysOf(alex, MONTH)).toMatchObject({
      on: { [day]: ["Dentist", "Lunch"] },
      leavesOutGoogle: true,
    });
    expect((await daysOf(sam, MONTH)).leavesOutGoogle).toBe(false);

    const mine = await calendarOf(alex);
    await mine.setOthersInMonth({ shown: true });
    expect(await daysOf(alex, MONTH)).toMatchObject({
      on: { [day]: ["Dentist", "Review", "Lunch"] },
      leavesOutGoogle: false,
    });
    expect((await mine.getGoogle({})).othersInMonth).toBe(true);

    await mine.setOthersInMonth({ shown: false });
    expect((await daysOf(alex, MONTH)).leavesOutGoogle).toBe(true);
  });

  it("has no other calendars to show in the month until Google Calendar is connected", async () => {
    const refused = await refusalOf((await calendarOf(sam)).setOthersInMonth({ shown: true }));
    expect(refused?.code).toBe(Code.FailedPrecondition);
  });

  it.each([
    [DAY, "2054-02-30"],
    [DAY, "2054-12"],
    [WEEK, "tomorrow"],
    [MONTH, "2054-13"],
    [CalendarRange.UNSPECIFIED, ""],
  ])("refuses a range that isn't one", async (range, date) => {
    const refused = await refusalOf((await calendarOf(sam)).getRange({ range, date }));
    expect(refused?.code).toBe(Code.InvalidArgument);
  });
});

describe("Google Calendar", () => {
  it("says whether it's connected, and what it shows, only for its member", async () => {
    const mine = await calendarOf(alex);
    expect(await mine.getGoogle({})).toMatchObject({ state: GoogleState.OFF, showing: [] });

    await showWorkCalendar();

    expect(await mine.getGoogle({})).toMatchObject({
      state: GoogleState.CONNECTED,
      showing: ["Work"],
      othersInMonth: false,
    });
    expect((await mine.listOthers({})).calendars).toMatchObject([
      { name: "Work", shown: true, busyOnly: false },
    ]);
    const theirs = await calendarOf(sam);
    expect(await theirs.getGoogle({})).toMatchObject({ state: GoogleState.OFF, showing: [] });
    expect((await refusalOf(theirs.listOthers({})))?.code).toBe(Code.FailedPrecondition);
  });

  it("can't list calendars that the member didn't let Foyer read", async () => {
    const scope = allScopes.replace(/\S+calendarlist\S+/, "");
    await new Account(alexes).connect({ scope });

    const refused = await refusalOf((await calendarOf(alex)).listOthers({}));
    expect(refused?.code).toBe(Code.FailedPrecondition);
  });
});

describe("connecting Google Calendar", () => {
  async function followed(address: string): Promise<string> {
    const asked = new URL(address).searchParams;
    const code = fakeGoogle.codeFor(asked.get("login_hint") ?? "", asked.get("scope") ?? "");
    const back = new URLSearchParams({ state: asked.get("state") ?? "", code });
    const { pathname } = new URL(asked.get("redirect_uri") ?? "");
    const response = await requestBackend(`${backendUrl}${pathname}?${back}`);
    await work();
    return response.headers.get("Location") ?? "";
  }

  it("gives an address where the member connects it, and changes nothing by itself", async () => {
    const mine = await calendarOf(alex);
    const { address } = await mine.connectGoogle({});
    expect((await mine.getGoogle({})).state).toBe(GoogleState.OFF);

    expect(await followed(address)).toMatch(/\/new\/settings$/);
    expect((await mine.getGoogle({})).state).toBe(GoogleState.CONNECTED);
    expect((await (await calendarOf(sam)).getGoogle({})).state).toBe(GoogleState.OFF);
  });

  it("is turned off with the calendars it showed", async () => {
    const mine = await calendarOf(alex);
    expect((await refusalOf(mine.disconnectGoogle({})))?.code).toBe(Code.FailedPrecondition);
    await showWorkCalendar();

    await mine.disconnectGoogle({});
    await work();

    expect(await mine.getGoogle({})).toMatchObject({ state: GoogleState.OFF, showing: [] });
    expect([...fakeGoogle.calendars.values()].some(({ madeByFoyer }) => madeByFoyer)).toBe(false);
  });
});

describe("the member's other Google calendars", () => {
  it("show and hide by their name or id", async () => {
    const account = new Account(alexes);
    const school = fakeGoogle.addOtherCalendar(account.subject, "School");
    fakeGoogle.addOtherCalendar(account.subject, "Work");
    await account.connect();
    const mine = await calendarOf(alex);
    const showing = async () => (await mine.getGoogle({})).showing;

    const { calendar } = await mine.setOther({ calendar: "work", shown: true });
    expect(calendar).toMatchObject({ name: "Work", shown: true });
    await mine.setOther({ calendar: school, shown: true });
    await mine.setOther({ calendar: school, shown: true });
    expect(await showing()).toEqual(["School", "Work"]);

    expect((await mine.setOther({ calendar: "Work", shown: false })).calendar?.shown).toBe(false);
    await mine.setOther({ calendar: "Work", shown: false });
    expect(await showing()).toEqual(["School"]);
  });

  it("have to be in their account, and be called by their id when two share a name", async () => {
    const account = new Account(alexes);
    const [one, other] = ["Work", "Work"].map((name) =>
      fakeGoogle.addOtherCalendar(account.subject, name),
    );
    const mine = await calendarOf(alex);
    const show = (calendar: string) => refusalOf(mine.setOther({ calendar, shown: true }));
    expect((await show("Work"))?.code).toBe(Code.FailedPrecondition);
    await account.connect();

    expect((await show("Sports"))?.code).toBe(Code.NotFound);
    expect((await show(""))?.code).toBe(Code.InvalidArgument);
    const both = await show("Work");
    expect(both?.code).toBe(Code.InvalidArgument);
    expect(both?.message).toContain(`${one}, ${other}`);
    expect(await show(other ?? "")).toBeNull();
  });
});

it("answers nobody without a key", async () => {
  const calendar = programWithoutKey(CalendarService);
  const calls = [
    calendar.getToday({}),
    calendar.getRange({ range: DAY }),
    calendar.getGoogle({}),
    calendar.listOthers({}),
    calendar.connectGoogle({}),
    calendar.disconnectGoogle({}),
    calendar.setOther({ calendar: "Work" }),
    calendar.setOthersInMonth({ shown: true }),
  ];
  const refused = await Promise.all(calls.map(refusalOf));
  expect(refused.every((why) => why?.code === Code.Unauthenticated)).toBe(true);
});

it("doesn't happen on a date that was skipped, and moves with one that was moved", async () => {
  const bins = newId();
  await make(
    itemCreate(bins, home, {
      title: "Bins",
      when: { starts: "2054-12-22" },
      repeat: "FREQ=WEEKLY;BYDAY=TU",
      repeatFrom: RepeatFrom.SCHEDULE,
    }),
    change("occurrenceSet", { itemId: bins, occurrence: "2054-12-29", skipped: true }),
    change("occurrenceSet", {
      itemId: bins,
      occurrence: "2055-01-05",
      when: { starts: "2055-01-07" },
    }),
  );

  expect((await daysOf(sam, WEEK, "2054-12-29")).on).toEqual({});
  expect((await daysOf(sam, WEEK, "2055-01-05")).on).toEqual({ "2055-01-07": ["Bins"] });
});
