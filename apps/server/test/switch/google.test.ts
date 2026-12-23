import { reset } from "cloudflare:test";
import { GoogleConnectionState as TodaysState } from "@foyer/shared/gen/foyer/calendar/v1/calendar_pb";
import { GoogleConnectionState } from "@foyer/shared/gen/foyer/documents/v1/google_calendar_pb";
import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type FakeEventFields, fakeGoogle } from "../../src/fake-google";
import { calendars, connectGoogle, work as workInTodays } from "../calendar-helpers";
import {
  change,
  convert,
  make,
  makeSpace,
  moveIn,
  moveOut,
  open,
  openNewApp,
  type Person,
} from "../conversion/home";
import { change as changeOf, type Device as NewDevice, theStore } from "../documents/device";
import { allScopes, passTime, readGoogle, work } from "../documents/google";
import { Device, itemCreate, itemSetDate, itemSetTime } from "../sync-device";
import { moveToTheNewApp, refusalOf, take } from "./steps";

const madrid = "Europe/Madrid";
const alexInGoogle = "dev:member@example.com";
const samInGoogle = "dev:housemate@example.com";
const minute = 60_000;

let alex: Person;
let sam: Person;
let garden: string;
let old: string;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2037-11-21T12:00:00Z") });
  alex = await moveIn("member@example.com");
  sam = await moveIn("housemate@example.com");
  garden = await makeSpace(alex, "Garden");
  await connectGoogle(alex.token, { timeZone: madrid, otherCalendars: true });
  await workInTodays();
  old = calendarIn(alexInGoogle, "Garden");
});

afterEach(async () => {
  moveOut();
  vi.useRealTimers();
  fakeGoogle.reset();
  await reset();
});

const at = (start: string, end: string): FakeEventFields => ({
  start: { dateTime: start, timeZone: madrid },
  end: { dateTime: end, timeZone: madrid },
});

const concert: FakeEventFields = {
  ...at("2037-12-05T20:00:00+01:00", "2037-12-05T22:00:00+01:00"),
  summary: "Concert",
  description: "Doors at 7",
};

const swimming: FakeEventFields = {
  ...at("2037-10-06T18:00:00+02:00", "2037-10-06T19:00:00+02:00"),
  summary: "Swimming",
  description: "Lane 3",
  recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=TU"],
};

function calendarIn(account: string, words: string): string {
  const found = [...fakeGoogle.calendars].filter(
    ([, { subject, madeByFoyer, name }]) =>
      subject === account && madeByFoyer && name.includes(words),
  );
  const [[id] = [], ...others] = found;
  if (!id || others.length > 0) throw new Error(`${found.length} calendars are called “${words}”.`);
  return id;
}

const foyerIn = (account: string) => {
  const found = [...fakeGoogle.calendars].find(
    ([, { subject, name }]) => subject === account && name === "Foyer",
  );
  if (!found) throw new Error("The account has no calendar called Foyer.");
  return found[0];
};

const calendarsIn = (account: string) => fakeGoogle.calendarsOf(account).map(({ name }) => name);

function eventsIn(calendarId: string) {
  return fakeGoogle
    .eventsOf(calendarId)
    .map(({ summary, description = "", start, recurrence }) => ({
      summary,
      description,
      start: start.dateTime ?? start.date ?? "",
      ...(recurrence ? { recurrence } : {}),
    }))
    .sort((a, b) => (Date.parse(a.start) < Date.parse(b.start) ? -1 : 1));
}

const titlesIn = (calendarId: string) => eventsIn(calendarId).map(({ summary }) => summary);

function eventCalled(calendarId: string, title: string): string {
  const found = fakeGoogle.eventsOf(calendarId).find(({ summary }) => summary === title);
  if (!found) throw new Error(`There's no event called “${title}”.`);
  return found.id;
}

async function addToTodays(calendarId: string, ...events: FakeEventFields[]): Promise<string[]> {
  const ids = events.map((fields) => fakeGoogle.addEvent(calendarId, fields).id);
  await readInTodays();
  return ids;
}

async function readInTodays(): Promise<void> {
  passTime(10 * minute);
  await workInTodays();
}

async function turnOn(): Promise<void> {
  await take("google");
  await work();
}

async function goBack(): Promise<void> {
  await take("go-back");
  await work();
}

async function connectInNewApp({ memberId }: Person, subject: string): Promise<void> {
  const connected = await theStore().connectGoogle(memberId, {
    subject,
    code: fakeGoogle.codeFor(subject, allScopes),
    codeVerifier: "verifier",
    redirectUri: "https://foyer.test/auth/google/callback",
    timeZone: madrid,
  });
  expect(connected).toBe("connected");
  await work();
}

async function sinceTheSwitch(person: Person): Promise<string> {
  const html = await (await open(person, "/since-the-switch.html")).text();
  return html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
}

async function titlesInTodays(device: Device): Promise<string[]> {
  const rows = (await device.catchUp()).flatMap(({ rows }) => rows);
  return rows.flatMap(({ row }) => (row.case === "item" ? [row.value.title] : []));
}

const itemCalled = (device: NewDevice, words: string) => {
  const found = [...device.items.values()].find(({ title }) => title === words);
  if (!found) throw new Error(`This device has no item called “${words}”.`);
  return found;
};

describe("turning on Google Calendar in the new app", () => {
  it("waits for the switch, and for the owner to ask for it", async () => {
    expect(await refusalOf("google")).toContain("Switch to the new app first.");

    await moveToTheNewApp();
    await work();

    expect((await take("status")).google).toMatchObject({ on: false, people: 0 });
    expect(await theStore().allowsGoogleCalendar()).toBe(false);
    expect(calendarsIn(alexInGoogle)).not.toContain("Foyer");
  });

  it("copies the events each connected person sees, past ones too, with their words", async () => {
    const past = { ...at("2037-11-02T10:00:00+01:00", "2037-11-02T11:00:00+01:00") };
    const [, series] = await addToTodays(old, concert, swimming, { ...past, summary: "Plumber" });
    fakeGoogle.changeEvent(old, `${series}_20371201T170000Z`, {
      ...at("2037-12-02T10:00:00+01:00", "2037-12-02T11:00:00+01:00"),
    });
    fakeGoogle.removeEvent(old, `${series}_20371208T170000Z`);
    await readInTodays();
    await moveToTheNewApp();

    await turnOn();

    const foyer = foyerIn(alexInGoogle);
    expect(eventsIn(foyer).filter(({ recurrence }) => recurrence)).toMatchObject([
      { summary: "Swimming", description: "Lane 3", recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=TU"] },
    ]);
    const upToChristmas = { to: Date.parse("2037-12-20T00:00:00Z") };
    const dates = fakeGoogle.instancesOf(foyer, eventCalled(foyer, "Swimming"), upToChristmas);
    expect(dates.map(({ start }) => Date.parse(start.dateTime ?? "")).slice(-3)).toEqual(
      ["2037-11-24T17:00:00Z", "2037-12-02T09:00:00Z", "2037-12-15T17:00:00Z"].map(Date.parse),
    );
    expect(eventsIn(foyer).find(({ summary }) => summary === "Concert")?.description).toBe(
      "Doors at 7",
    );
    expect(titlesIn(foyer)).toContain("Plumber");
    expect(calendarsIn(samInGoogle)).not.toContain("Foyer");
  });

  it("changes nothing in Foyer, once Google has it all and was read again", async () => {
    const [, series] = await addToTodays(old, concert, swimming);
    fakeGoogle.changeEvent(old, `${series}_20371201T170000Z`, {
      ...at("2037-12-02T10:00:00+01:00", "2037-12-02T11:00:00+01:00"),
    });
    await readInTodays();
    await moveToTheNewApp();
    const before = await openNewApp(alex);

    await turnOn();
    await readGoogle();

    const after = await openNewApp(alex);
    expect(after.holds().items).toEqual(before.holds().items);
    expect(after.holds().occurrences).toEqual(before.holds().occurrences);
    expect(await sinceTheSwitch(alex)).toContain("Nothing was written since.");
  });

  it("puts tasks with a time in from that day on, and leaves out those of days before", async () => {
    const tasks = { kind: ItemKind.TASK, spaceId: garden };
    const before = await make(alex, itemCreate({ ...tasks, title: "Sweep the leaves" }));
    const after = await make(alex, itemCreate({ ...tasks, title: "Plant the bulbs" }));
    await change(
      alex,
      itemSetDate(before, "2037-11-10"),
      itemSetTime(before, "10:00"),
      itemSetDate(after, "2037-11-28"),
      itemSetTime(after, "10:00"),
    );
    await moveToTheNewApp();

    await turnOn();

    expect(titlesIn(foyerIn(alexInGoogle))).toEqual(["Plant the bulbs"]);
  });

  it("leaves today's calendars as they are, and stops keeping them in step", async () => {
    await addToTodays(old, concert, swimming);
    const before = eventsIn(old);
    await moveToTheNewApp();
    await turnOn();

    const device = await openNewApp(alex);
    const title = changeOf("itemSetTitle", {
      itemId: itemCalled(device, "Concert").id,
      title: "Choir concert",
    });
    expect(await device.make(title)).toEqual([null]);
    await work();

    expect(titlesIn(foyerIn(alexInGoogle))).toContain("Choir concert");
    expect(eventsIn(old)).toEqual(before);
  });

  it("shows the other calendars each person chose, read again, and only to them", async () => {
    const atWork = fakeGoogle.addOtherCalendar(alexInGoogle, "Work");
    fakeGoogle.addEvent(atWork, { ...concert, summary: "Quarterly review" });
    await calendars(alex.token).showGoogleCalendar(atWork);
    await readInTodays();
    await moveToTheNewApp();

    await turnOn();

    const device = await openNewApp(alex);
    expect([...device.otherCalendars.values()].map(({ name }) => name)).toEqual(["Work"]);
    expect([...device.otherEvents.values()].map(({ title }) => title)).toEqual([
      "Quarterly review",
    ]);
    expect((await openNewApp(sam)).otherCalendars.size).toBe(0);
  });

  it("asks whoever Google had stopped letting in to connect again", async () => {
    fakeGoogle.revokeAccessOf(alexInGoogle);
    await readInTodays();
    await moveToTheNewApp();

    await turnOn();

    const { NEEDS_CONNECTING_AGAIN } = GoogleConnectionState;
    const { googleConnections } = await openNewApp(alex);
    expect(googleConnections.get(alex.memberId)?.state).toBe(NEEDS_CONNECTING_AGAIN);
    expect((await take("status")).google).toMatchObject({ people: 1, toConnectAgain: 1 });

    await connectInNewApp(alex, alexInGoogle);

    expect(calendarsIn(alexInGoogle)).toContain("Foyer");
    expect((await take("status")).google).toMatchObject({ people: 1, toConnectAgain: 0 });
  });

  it("doesn't turn it on again for someone who turned it off since", async () => {
    await moveToTheNewApp();
    await turnOn();
    await theStore().turnOffGoogle(alex.memberId);
    await work();

    await turnOn();

    expect((await take("status")).google).toMatchObject({ on: true, people: 0 });
    expect(calendarsIn(alexInGoogle)).not.toContain("Foyer");
  });

  it("says what's left to do while Google can't be reached", async () => {
    await addToTodays(old, concert);
    await moveToTheNewApp();
    fakeGoogle.down = true;

    await turnOn();
    const waiting = (await take("status")).google;
    fakeGoogle.down = false;
    await readGoogle();

    expect(waiting).toMatchObject({ on: true, people: 1, calendarsToMake: 1 });
    expect((await take("status")).google).toEqual({
      on: true,
      ...{ people: 1, toConnectAgain: 0, calendarsToMake: 0, toWrite: 0, calendarsToDelete: 0 },
    });
    expect(titlesIn(foyerIn(alexInGoogle))).toEqual(["Concert"]);
  });
});

describe("going back once Google Calendar is on", () => {
  it("deletes the new app's calendars, and goes on with today's, both ways", async () => {
    await addToTodays(old, concert);
    await moveToTheNewApp();
    await turnOn();

    await goBack();

    expect(calendarsIn(alexInGoogle)).not.toContain("Foyer");
    expect((await take("status")).google).toMatchObject({ on: false, people: 0 });
    expect((await openNewApp(alex)).googleConnections.size).toBe(0);
    const device = await Device.connect(alex.token);
    await device.welcome();
    await addToTodays(old, { ...concert, summary: "Dentist" });
    expect(await titlesInTodays(device)).toContain("Dentist");
    const picnic = { kind: ItemKind.EVENT, spaceId: garden, title: "Picnic" };
    const [startsOn, endsOn] = ["2037-12-10", "2037-12-10"];
    await device.push(itemCreate({ ...picnic, startsOn, endsOn }));
    await workInTodays();
    device.close();
    expect(titlesIn(old)).toEqual(expect.arrayContaining(["Concert", "Dentist", "Picnic"]));
  });

  it("writes again a calendar of today's that was deleted meanwhile", async () => {
    await addToTodays(old, concert);
    await moveToTheNewApp();
    await turnOn();
    fakeGoogle.calendars.delete(old);

    await goBack();
    await readInTodays();
    await readInTodays();

    expect(titlesIn(calendarIn(alexInGoogle, "Garden"))).toEqual(["Concert"]);
  });

  it("lists what was changed in Google since the switch, up to going back", async () => {
    await addToTodays(old, concert, swimming, { ...concert, summary: "Opera" });
    await moveToTheNewApp();
    await turnOn();
    const foyer = foyerIn(alexInGoogle);
    fakeGoogle.addEvent(foyer, { ...concert, summary: "Dentist" });
    fakeGoogle.changeEvent(foyer, eventCalled(foyer, "Concert"), { summary: "Choir concert" });
    fakeGoogle.removeEvent(foyer, eventCalled(foyer, "Opera"));
    const series = eventCalled(foyer, "Swimming");
    fakeGoogle.removeEvent(foyer, `${series}_20371201T170000Z`);
    fakeGoogle.changeEvent(foyer, `${series}_20371208T170000Z`, {
      ...at("2037-12-09T10:00:00+01:00", "2037-12-09T11:00:00+01:00"),
    });

    await goBack();

    const page = await sinceTheSwitch(alex);
    expect(page).toMatch(/Added Dentist/);
    expect(page).toMatch(/Changed Choir concert/);
    expect(page).toMatch(/Deleted Opera/);
    expect(page).toMatch(/Changed Swimming.*skipped on 2037-12-01/);
    expect(page).toMatch(/Changed Swimming.*2037-12-08 moved to 2037-12-09 10:00/);
  });

  it("goes back while Google can't be reached, and deletes the calendars later", async () => {
    await moveToTheNewApp();
    await turnOn();
    fakeGoogle.down = true;

    await goBack();
    const waiting = await take("status");
    fakeGoogle.down = false;
    passTime(60 * minute);
    await work();

    expect(waiting).toMatchObject({ wentBackAt: expect.any(Number), frozenAt: null });
    expect(waiting.google.calendarsToDelete).toBe(1);
    expect((await take("status")).google.calendarsToDelete).toBe(0);
    expect(calendarsIn(alexInGoogle)).not.toContain("Foyer");
    expect(fakeGoogle.hasAccess(alexInGoogle)).toBe(true);
  });

  it("ends the access that only the new app was given", async () => {
    await moveToTheNewApp();
    await turnOn();
    await connectInNewApp(sam, samInGoogle);
    expect(calendarsIn(samInGoogle)).toContain("Foyer");

    await goBack();

    expect(calendarsIn(samInGoogle)).not.toContain("Foyer");
    expect(fakeGoogle.hasAccess(samInGoogle)).toBe(false);
    expect(fakeGoogle.hasAccess(alexInGoogle)).toBe(true);
  });

  it("has whoever turned it off in the new app connect again in today's", async () => {
    await moveToTheNewApp();
    await turnOn();
    await theStore().turnOffGoogle(alex.memberId);
    await work();
    expect(fakeGoogle.hasAccess(alexInGoogle)).toBe(false);

    await goBack();
    await readInTodays();

    const device = await Device.connect(alex.token);
    await device.welcome();
    const rows = (await device.catchUp()).flatMap(({ rows }) => rows);
    device.close();
    const states = rows.flatMap(({ row }) =>
      row.case === "googleConnection" ? [row.value.state] : [],
    );
    expect(states).toEqual([TodaysState.NEEDS_RECONNECTING]);
  });

  it("can switch and turn it on again, with one new calendar", async () => {
    await addToTodays(old, concert);
    await moveToTheNewApp();
    await turnOn();
    await goBack();

    await take("freeze");
    expect(await convert()).toEqual([]);
    await take("switch");
    await turnOn();

    expect(titlesIn(foyerIn(alexInGoogle))).toEqual(["Concert"]);
    expect(fakeGoogle.hasAccess(alexInGoogle)).toBe(true);
  });
});
