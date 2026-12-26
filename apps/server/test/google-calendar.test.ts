import { reset, runInDurableObject } from "cloudflare:test";
import { moveDate, newId } from "@foyer/shared";
import { GoogleConnectionState } from "@foyer/shared/gen/foyer/documents/v1/google_calendar_pb";
import { type Item, RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeGoogle } from "../src/fake-google";
import {
  change,
  checkDevices,
  type Device,
  itemCreate,
  join,
  lineCreate,
  makeSpace,
  theStore,
} from "./device";
import { Account, allScopes, passTime, readGoogle, work } from "./google";

const minute = 60_000;
const day = 24 * 60 * minute;

const aheadOfRealAlarms = Date.UTC(2054, 11, 22, 9);

const hundredsOfEventsOnABusyMachine = 20_000;

let ana: Device;
let ben: Device;
let anas: Account;
let bens: Account;
let home: string;
let private_: string;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: aheadOfRealAlarms });
  fakeGoogle.reset();
  ana = await join("Ana");
  ben = await join("Ben");
  home = await makeSpace(ana, "Home");
  private_ = await makeSpace(ana, "Presents", false);
  anas = new Account(ana);
  bens = new Account(ben);
});

afterEach(async () => {
  await work();
  await checkDevices();
  vi.useRealTimers();
  await reset();
});

const at = (starts: string, ends = "", timeZone = "") => ({ starts, ends, timeZone });

const weekly = (byDay: string) => ({
  repeat: `FREQ=WEEKLY;BYDAY=${byDay}`,
  repeatFrom: RepeatFrom.SCHEDULE,
});

async function make(device: Device, ...changes: Parameters<Device["make"]>): Promise<void> {
  expect(await device.make(...changes)).toEqual(changes.map(() => null));
  await work();
  await device.sync();
}

async function add(
  parentId: string,
  title: string,
  values: Parameters<typeof itemCreate>[2],
  device = ana,
): Promise<string> {
  const id = newId();
  await make(device, itemCreate(id, parentId, { title, ...values }));
  return id;
}

async function rowsReadWhile(doing: () => Promise<void>): Promise<number> {
  const queries = await runInDurableObject(theStore(), (_, { storage }) =>
    vi.spyOn(storage.sql, "exec"),
  );
  await doing();
  return runInDurableObject(theStore(), () => {
    const cursors = queries.mock.results.map(({ value }) => value as SqlStorageCursor<never>);
    queries.mockRestore();
    return cursors.reduce((sum, { rowsRead }) => sum + rowsRead, 0);
  });
}

async function called(device: Device, title: string): Promise<Item> {
  await device.sync();
  const found = [...device.items.values()].filter((item) => item.title === title);
  if (found.length !== 1 || !found[0]) throw new Error(`${found.length} items are “${title}”.`);
  return found[0];
}

const isOn = (item: Item | undefined) =>
  item?.when && [item.when.starts, item.when.ends, item.when.timeZone];

describe("turning on Google Calendar", () => {
  it("makes one calendar in the member's account and puts in it what has a time", async () => {
    await add(home, "Dinner", { when: at("2054-12-23T20:30", "2054-12-23T22:00") });
    await add(private_, "Fitting", { when: at("2054-12-28T10:00") });
    await add(home, "Buy a tree", { when: at("2054-12-23") });
    await add(home, "Paint the door", {});

    expect(await anas.connect()).toBe("connected");

    expect(fakeGoogle.calendars.get(anas.calendarId)?.name).toBe("Foyer");
    expect(anas.sees).toEqual([
      { title: "Dinner", from: "2054-12-23T19:30:00Z", to: "2054-12-23T21:00:00Z" },
      { title: "Fitting", from: "2054-12-28T09:00:00Z", to: "2054-12-28T09:30:00Z" },
    ]);
    await ana.sync();
    expect([...ana.googleConnections.values()].map(({ state }) => state)).toEqual([
      GoogleConnectionState.CONNECTED,
    ]);
  });

  it("puts past events in too, but only tasks from that day on", async () => {
    await add(home, "Opera", { when: at("2054-03-01T19:00") });
    await add(home, "Call the bank", { task: true, when: at("2054-12-21T10:00") });
    await add(home, "Call the school", { task: true, when: at("2054-12-22T08:00") });

    await anas.connect();

    expect(anas.sees.map(({ title }) => title)).toEqual(["Opera", "Call the school"]);
  });

  it("puts a shared item in each connected member's calendar, and a private one in its owner's", async () => {
    await add(home, "Dinner", { when: at("2054-12-23T20:30") });
    await add(private_, "Fitting", { when: at("2054-12-28T10:00") });

    await anas.connect();
    await bens.connect({ timeZone: "Europe/London" });

    expect(anas.sees.map(({ title }) => title)).toEqual(["Dinner", "Fitting"]);
    expect(bens.sees).toEqual([
      { title: "Dinner", from: "2054-12-23T20:30:00Z", to: "2054-12-23T21:00:00Z" },
    ]);
  });

  it("goes on a few at a time until everything is there, with a pause after hundreds", {
    timeout: hundredsOfEventsOnABusyMachine,
  }, async () => {
    const ids = Array.from({ length: 640 }, () => newId());
    const events = ids.map((id, index) =>
      itemCreate(id, home, { title: `Event ${index}`, when: at("2054-12-28T10:00") }),
    );
    for (let from = 0; from < events.length; from += 100) {
      await make(ana, ...events.slice(from, from + 100));
    }

    await anas.connect();
    expect(anas.events.length).toBeGreaterThan(500);
    expect(anas.events.length).toBeLessThan(events.length);

    passTime(minute);
    await work();
    expect(anas.events).toHaveLength(events.length);
  });

  it("only takes the account the member signs in with, and access to calendars", async () => {
    expect(await anas.connect({ account: "someone-else" })).toBe("other-account");
    expect(await anas.connect({ scope: "openid" })).toBe("no-access");
    await ana.sync();
    expect(ana.googleConnections.size).toBe(0);
  });
});

describe("a change in Foyer", () => {
  beforeEach(async () => {
    await anas.connect();
    await bens.connect();
  });

  it("reaches everyone's calendar", async () => {
    const id = await add(home, "Dinner", { when: at("2054-12-23T20:30") });

    await make(ana, change("itemSetTitle", { itemId: id, title: "Supper" }));
    await make(ben, change("itemSetWhen", { itemId: id, when: at("2054-12-24T21:00") }));

    const supper = {
      title: "Supper",
      from: "2054-12-24T20:00:00Z",
      to: "2054-12-24T20:30:00Z",
    };
    expect(anas.sees).toEqual([supper]);
    expect(bens.sees).toEqual([supper]);
  });

  it("makes an event all-day when it loses its time, and takes it out when it loses its date", async () => {
    const id = await add(home, "Dinner", { when: at("2054-12-23T20:30") });

    await make(ana, change("itemSetWhen", { itemId: id, when: at("2054-12-23") }));
    expect(anas.sees).toEqual([{ title: "Dinner", from: "2054-12-23", to: "2054-12-24" }]);

    await make(ana, change("itemSetWhen", { itemId: id }));
    expect(anas.sees).toEqual([]);
  });

  it("deletes an event, and brings it back", async () => {
    const id = await add(home, "Dinner", { when: at("2054-12-23T20:30") });

    await make(ben, change("delete", { id }));
    expect(anas.sees).toEqual([]);

    await make(ben, change("restore", { id }));
    expect(anas.sees.map(({ title }) => title)).toEqual(["Dinner"]);
  });

  it("adds and takes away the others' copies as something is shared and made private", async () => {
    const id = await add(private_, "Fitting", { when: at("2054-12-28T10:00") });
    expect(bens.sees).toEqual([]);

    await make(ana, change("move", { id, parentId: home, position: "" }));
    expect(bens.sees.map(({ title }) => title)).toEqual(["Fitting"]);

    await make(ana, change("move", { id, parentId: private_, position: "" }));
    expect(bens.sees).toEqual([]);
    expect(anas.sees.map(({ title }) => title)).toEqual(["Fitting"]);
  });

  it("adds a whole space's events to everyone's calendar once it's shared", async () => {
    await add(private_, "Fitting", { when: at("2054-12-28T10:00") });

    await make(ana, change("spaceSetShared", { spaceId: private_, shared: true }));

    expect(bens.sees.map(({ title }) => title)).toEqual(["Fitting"]);
  });

  it("takes only what's to come out when a space is archived, until it's restored", async () => {
    await add(home, "Opera", { when: at("2054-12-01T19:00") });
    await add(home, "Dinner", { when: at("2054-12-23T20:30") });
    await add(home, "Yoga", { when: at("2054-12-07T18:00"), ...weekly("MO") });
    const dates = ["2054-12-07T17:00:00Z", "2054-12-14T17:00:00Z", "2054-12-21T17:00:00Z"];

    await make(ana, change("spaceSetArchived", { spaceId: home, archived: true }));

    expect(anas.sees.map(({ title }) => title)).toEqual(["Opera", "Yoga"]);
    expect(anas.dates("Yoga", "2055-02-01")).toEqual(dates);

    passTime(20 * day);
    await make(ana, change("spaceSetColour", { spaceId: private_, colour: "plum" }));
    await make(ana, change("spaceSetArchived", { spaceId: home, archived: false }));

    expect(anas.sees.map(({ title }) => title)).toEqual(["Opera", "Yoga", "Dinner"]);
    expect(anas.dates("Yoga", "2055-01-05")).toEqual([
      ...dates,
      "2054-12-28T17:00:00Z",
      "2055-01-04T17:00:00Z",
    ]);
  });

  it("is at the same moment for someone in another time zone, whatever days it takes", async () => {
    await add(home, "Call", { when: at("2054-12-28T10:00", "", "America/New_York") });
    await add(home, "Trip", { when: at("2054-12-29T18:00", "2054-12-31") });

    expect(anas.sees).toEqual([
      { title: "Call", from: "2054-12-28T15:00:00Z", to: "2054-12-28T15:30:00Z" },
      { title: "Trip", from: "2054-12-29T17:00:00Z", to: "2054-12-31T23:00:00Z" },
    ]);
  });

  it("never sends a document's text", async () => {
    const id = await add(home, "Dinner", { when: at("2054-12-23T20:30") });
    await make(ana, lineCreate(newId(), id, "A secret"));

    expect(anas.event("Dinner").description).toBe("");
  });

  it("waits while Google can't be reached", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fakeGoogle.down = true;
    await add(home, "Dinner", { when: at("2054-12-23T20:30") });
    expect(anas.sees).toEqual([]);

    fakeGoogle.down = false;
    passTime(2 * minute);
    await work();

    expect(anas.sees.map(({ title }) => title)).toEqual(["Dinner"]);
  });
});

describe("something that repeats", () => {
  beforeEach(async () => {
    await anas.connect();
  });

  it("is one series, at the same time of day through the year", async () => {
    await add(home, "Yoga", { when: at("2054-12-28T18:00", "2054-12-28T19:00"), ...weekly("MO") });

    expect(anas.sees).toEqual([
      {
        title: "Yoga",
        from: "2054-12-28T17:00:00Z",
        to: "2054-12-28T18:00:00Z",
        repeats: "RRULE:FREQ=WEEKLY;BYDAY=MO",
      },
    ]);
    expect(anas.event("Yoga").start.timeZone).toBe("Europe/Madrid");
    expect(anas.dates("Yoga", "2055-04-01").at(-1)).toBe("2055-03-29T16:00:00Z");
  });

  it("ends after its last date", async () => {
    const until = { repeat: "FREQ=DAILY;UNTIL=20541225", repeatFrom: RepeatFrom.SCHEDULE };
    await add(home, "Advent", { when: at("2054-12-23T00:30"), ...until });

    expect(anas.dates("Advent", "2055-01-01")).toEqual([
      "2054-12-22T23:30:00Z",
      "2054-12-23T23:30:00Z",
      "2054-12-24T23:30:00Z",
    ]);
  });

  it("moves and skips single dates, and puts them back", async () => {
    const itemId = await add(home, "Yoga", { when: at("2054-12-28T18:00"), ...weekly("MO") });

    const moved = { occurrence: "2055-01-04", when: at("2055-01-05T19:00") };
    await make(
      ana,
      change("occurrenceSet", { itemId, ...moved }),
      change("occurrenceSet", { itemId, occurrence: "2055-01-11", skipped: true }),
    );
    const [first, last] = ["2054-12-28T17:00:00Z", "2055-01-18T17:00:00Z"];
    expect(anas.dates("Yoga", "2055-01-20")).toEqual([first, "2055-01-05T18:00:00Z", last]);

    await make(
      ana,
      change("occurrenceSet", { itemId, occurrence: "2055-01-04" }),
      change("occurrenceSet", { itemId, occurrence: "2055-01-11" }),
    );
    const between = ["2055-01-04T17:00:00Z", "2055-01-11T17:00:00Z"];
    expect(anas.dates("Yoga", "2055-01-20")).toEqual([first, ...between, last]);
  });

  it("keeps its changed dates when its time changes", async () => {
    const itemId = await add(home, "Yoga", { when: at("2054-12-28T18:00"), ...weekly("MO") });
    const moved = { occurrence: "2055-01-04", when: at("2055-01-05T19:00") };
    await make(ana, change("occurrenceSet", { itemId, ...moved }));

    await make(ana, change("itemSetWhen", { itemId, when: at("2054-12-28T20:00") }));

    expect(anas.dates("Yoga", "2055-01-12")).toEqual([
      "2054-12-28T19:00:00Z",
      "2055-01-05T18:00:00Z",
      "2055-01-11T19:00:00Z",
    ]);
  });

  it("shows a date that became an item of its own once, in the series' place", async () => {
    const seriesId = await add(home, "Yoga", { when: at("2054-12-28T18:00"), ...weekly("MO") });

    const own = { seriesId, occurrence: "2055-01-04", when: at("2055-01-04T18:00") };
    const ownId = await add(home, "Yoga in the park", own);
    expect(anas.dates("Yoga", "2055-01-12")).toHaveLength(3);
    expect(anas.event("Yoga in the park").recurringEventId).toBe(
      anas.events.find(({ recurrence }) => recurrence)?.id,
    );

    await make(ana, change("delete", { id: ownId }));
    expect(anas.dates("Yoga", "2055-01-12")).toEqual([
      "2054-12-28T17:00:00Z",
      "2055-01-11T17:00:00Z",
    ]);
  });

  it("goes in on all its dates once one of them gets their first time", async () => {
    const bins = { task: true, when: at("2054-12-28"), ...weekly("MO") };
    const item = ana.items.get(await add(home, "Bins", bins));
    if (!item) throw new Error("There are no bins.");
    expect(anas.sees).toEqual([]);

    const date = { occurrence: "2054-12-28", when: at("2054-12-28") };
    await make(ana, ...moveDate(item, date, at("2054-12-28T20:00", "2054-12-28T20:20")));

    expect(anas.dates("Bins", "2055-01-12")).toEqual([
      "2054-12-28T19:00:00Z",
      "2055-01-04T19:00:00Z",
      "2055-01-11T19:00:00Z",
    ]);
  });

  it("keeps a date's own event, made while the series had no time, once the series has one", async () => {
    const series = { when: at("2054-12-27"), repeat: "FREQ=DAILY;INTERVAL=2" };
    const seriesId = await add(home, "Yoga", { ...series, repeatFrom: RepeatFrom.SCHEDULE });
    const own = { seriesId, occurrence: "2054-12-27", when: at("2054-12-27T15:00") };
    const ownId = await add(home, "Yoga in the park", own);

    await make(ana, change("itemSetWhen", { itemId: seriesId, when: at("2054-12-27T16:30") }));
    await readGoogle();
    await make(ana, change("itemSetTitle", { itemId: ownId, title: "Yoga by the river" }));
    await readGoogle();

    const titles = anas.events.map(({ summary }) => summary);
    expect(titles.filter((title) => title !== "Yoga")).toEqual(["Yoga by the river"]);
    expect(anas.event("Yoga by the river").start.dateTime).toBe("2054-12-27T14:00:00Z");
    expect(anas.dates("Yoga", "2054-12-30")).toEqual(["2054-12-29T15:30:00Z"]);
  });

  it("doesn't change in Google as a task's dates are ticked", async () => {
    const times = { repeat: "FREQ=WEEKLY;COUNT=5;BYDAY=TU", repeatFrom: RepeatFrom.SCHEDULE };
    const task = { task: true, when: at("2054-12-22T08:00"), ...times };
    const itemId = await add(home, "Bins", task);
    const before = anas.event("Bins");
    const { etag } = before;

    const occurrence = "2054-12-22";
    await make(ana, change("itemTick", { tickId: newId(), itemId, occurrence, today: occurrence }));

    expect(isOn(ana.items.get(itemId))?.[0]).toBe("2054-12-29T08:00");
    expect(anas.event("Bins").etag).toBe(etag);
    expect(anas.dates("Bins", "2055-06-01")).toHaveLength(5);
  });

  it("shows only the next date of a task that repeats from when it's ticked", async () => {
    const often = { repeat: "FREQ=DAILY;INTERVAL=3", repeatFrom: RepeatFrom.TICK };
    const itemId = await add(home, "Water", { task: true, when: at("2054-12-22T08:00"), ...often });
    expect(anas.sees.map(({ from, repeats }) => [from, repeats])).toEqual([
      ["2054-12-22T07:00:00Z", undefined],
    ]);

    const occurrence = "2054-12-22";
    await make(ana, change("itemTick", { tickId: newId(), itemId, occurrence, today: occurrence }));

    expect(anas.sees.map(({ from }) => from)).toEqual(["2054-12-25T07:00:00Z"]);
  });

  it("becomes a single event once it stops repeating", async () => {
    const itemId = await add(home, "Yoga", { when: at("2054-12-28T18:00"), ...weekly("MO") });

    await make(ana, change("itemSetRepeat", { itemId }));

    expect(anas.sees).toEqual([
      { title: "Yoga", from: "2054-12-28T17:00:00Z", to: "2054-12-28T17:30:00Z" },
    ]);
  });
});

describe("a change in Google", () => {
  beforeEach(async () => {
    await anas.connect();
    await bens.connect();
  });

  const event = (summary: string, from: string, to: string) => ({
    summary,
    start: { dateTime: from },
    end: { dateTime: to },
  });

  it("puts something added there in that member's Inbox", async () => {
    await anas.add(event("Dentist", "2055-01-08T09:00:00Z", "2055-01-08T09:45:00Z"));

    const dentist = await called(ana, "Dentist");
    expect(dentist.parentId).toBe(ana.space(SpaceKind.INBOX));
    expect(dentist.task).toBe(false);
    expect(isOn(dentist)).toEqual(["2055-01-08T10:00", "2055-01-08T10:45", "Europe/Madrid"]);
    await ben.sync();
    expect([...ben.items.values()].some(({ title }) => title === "Dentist")).toBe(false);
    expect(anas.events).toHaveLength(1);
  });

  it("puts it on the Inbox's page, after what's there and in the order it came", async () => {
    const inbox = ana.space(SpaceKind.INBOX);
    const bulbs = await add(inbox, "Buy bulbs", { task: true });
    for (const [title, hour] of [
      ["Dentist", "14"],
      ["Swimming", "09"],
    ] as const) {
      await anas.add(event(title, `2055-01-08T${hour}:00:00Z`, `2055-01-08T${hour}:45:00Z`));
    }

    const [dentist, swimming] = [await called(ana, "Dentist"), await called(ana, "Swimming")];
    expect(ana.rowsOf(inbox)).toEqual([bulbs, dentist.id, swimming.id]);
  });

  it("takes all-day events, and shows them in Foyer", async () => {
    await anas.add({
      summary: "Holiday",
      start: { date: "2054-12-28" },
      end: { date: "2055-01-02" },
    });

    expect(isOn(await called(ana, "Holiday"))).toEqual(["2054-12-28", "2055-01-01", ""]);
    expect(anas.sees).toEqual([{ title: "Holiday", from: "2054-12-28", to: "2055-01-02" }]);
  });

  it("changes a shared item for everyone, once", async () => {
    const id = await add(home, "Dinner", { when: at("2054-12-23T20:30") });

    await bens.change(
      bens.event("Dinner").id,
      event("Supper", "2054-12-23T20:00:00Z", "2054-12-23T20:30:00Z"),
    );

    await ana.sync();
    expect(ana.items.get(id)?.title).toBe("Supper");
    expect(isOn(ana.items.get(id))).toEqual(["2054-12-23T21:00", "", ""]);
    expect(anas.sees).toEqual(bens.sees);
    expect(anas.sees).toHaveLength(1);
  });

  it("keeps a description everyone who sees the item reads, and never a document's text", async () => {
    const id = await add(home, "Dinner", { when: at("2054-12-23T20:30") });

    await anas.change(anas.event("Dinner").id, {
      description: "Table for <b>four</b><br>Ask for Eva",
    });

    await ben.sync();
    expect(ben.items.get(id)?.googleDescription).toBe("Table for four\nAsk for Eva");
    expect(bens.event("Dinner").description).toBe("Table for four\nAsk for Eva");
    expect(anas.event("Dinner").description).toBe("Table for <b>four</b><br>Ask for Eva");
  });

  it("keeps as much of a long description as fits in everyone's calendar", async () => {
    await bens.connect();
    const id = await add(home, "Dinner", { when: at("2054-12-23T20:30") });

    const description = "Use &lt;b&gt; & more<br>".repeat(340);
    await anas.change(anas.event("Dinner").id, { description });

    await ben.sync();
    const kept = ben.items.get(id)?.googleDescription ?? "";
    expect("Use <b> & more\n".repeat(340).startsWith(kept)).toBe(true);
    const lines = kept.split("\n").map(() => "Use &lt;b&gt; &amp; more<br>");
    expect(lines.length).toBeGreaterThan(280);
    const written = `<span>${lines.join("")}`;
    expect(written.startsWith((bens.event("Dinner").description ?? "").slice(0, -7))).toBe(true);
    expect(bens.event("Dinner").description).toMatch(/^<span>.*<\/span>$/);
    expect(anas.event("Dinner").description).toBe(description);
  });

  it("keeps a description that looks like Google's formatting as it was written", async () => {
    const id = await add(home, "Dinner", { when: at("2054-12-23T20:30") });
    const written = "Bring <b> & 2 < 3";

    await anas.change(anas.event("Dinner").id, {
      description: "Bring &lt;b&gt; &amp; 2 &lt; 3<br>",
    });
    await bens.change(bens.event("Dinner").id, { summary: "Supper" });

    await ana.sync();
    expect(ana.items.get(id)?.googleDescription).toBe(written);
    expect(ana.items.get(id)?.title).toBe("Supper");
  });

  it("is put back as Foyer has it when Foyer can't take it", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const series = { when: at("2054-12-27"), repeat: "FREQ=DAILY;INTERVAL=2" };
    const seriesId = await add(home, "Yoga", { ...series, repeatFrom: RepeatFrom.SCHEDULE });
    const own = { seriesId, occurrence: "2054-12-27", when: at("2054-12-27T15:00") };
    const ownId = await add(home, "Yoga in the park", own);
    const before = anas.sees;

    await anas.change(anas.event("Yoga in the park").id, {
      recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=SU"],
    });

    expect(anas.sees).toEqual(before);
    await ana.sync();
    expect(ana.items.get(ownId)?.repeat).toBe("");
  });

  it("deletes a shared event for everyone", async () => {
    const id = await add(home, "Dinner", { when: at("2054-12-23T20:30") });

    await bens.remove(bens.event("Dinner").id);

    await ana.sync();
    expect(ana.has(id)).toBe(false);
    expect(anas.sees).toEqual([]);
  });

  it("clears a task's date when its event is deleted, and keeps the task", async () => {
    const id = await add(home, "Bins", {
      task: true,
      when: at("2054-12-23T08:00"),
      ...weekly("WE"),
    });

    await bens.remove(bens.event("Bins").id);

    await ana.sync();
    const bins = ana.items.get(id);
    expect([bins?.title, bins?.when, bins?.repeat]).toEqual(["Bins", undefined, ""]);
    expect(anas.sees).toEqual([]);
  });

  it("wins when it was made after Foyer's, and loses when it was made before", async () => {
    const id = await add(home, "Dinner", { when: at("2054-12-23T20:30") });
    const { id: eventId } = anas.event("Dinner");

    fakeGoogle.down = true;
    vi.spyOn(console, "error").mockImplementation(() => {});
    await make(ana, change("itemSetTitle", { itemId: id, title: "From Foyer" }));
    passTime(minute);
    fakeGoogle.changeEvent(anas.calendarId, eventId, { summary: "From Google" });
    fakeGoogle.down = false;
    await readGoogle();
    await ana.sync();
    expect(ana.items.get(id)?.title).toBe("From Google");

    fakeGoogle.down = true;
    fakeGoogle.changeEvent(anas.calendarId, eventId, { summary: "Google again" });
    passTime(minute);
    await make(ana, change("itemSetTitle", { itemId: id, title: "Foyer again" }));
    fakeGoogle.down = false;
    await readGoogle();
    await ana.sync();
    expect(ana.items.get(id)?.title).toBe("Foyer again");
    expect(anas.event("Foyer again").id).toBe(eventId);
    expect(bens.sees.map(({ title }) => title)).toEqual(["Foyer again"]);
  });

  it("is ignored in an archived space, where a deletion only takes the event away", async () => {
    const id = await add(home, "Opera", { when: at("2054-12-01T19:00") });
    await make(ana, change("spaceSetArchived", { spaceId: home, archived: true }));

    await anas.change(anas.event("Opera").id, { summary: "Theatre" });
    await bens.remove(bens.event("Opera").id);

    await ana.sync();
    expect(ana.items.get(id)?.title).toBe("Opera");
    expect(ana.has(id)).toBe(true);
  });

  it("reads everything again when Google asks for it, and deletes what's missing", async () => {
    const kept = await add(home, "Dinner", { when: at("2054-12-23T20:30") });
    const missing = await add(home, "Lunch", { when: at("2054-12-23T14:00") });

    fakeGoogle.removeEvent(anas.calendarId, anas.event("Lunch").id);
    fakeGoogle.dropSyncTokens(anas.calendarId);
    await readGoogle();

    await ana.sync();
    expect(ana.has(kept)).toBe(true);
    expect(ana.has(missing)).toBe(false);
  });

  it("deletes an event only once Google can say that its calendar is still there", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const id = await add(home, "Dinner", { when: at("2054-12-23T20:30") });
    fakeGoogle.failingToList = true;
    await anas.remove(anas.event("Dinner").id);
    await ana.sync();
    expect(ana.has(id)).toBe(true);

    fakeGoogle.failingToList = false;
    await readGoogle();

    await ana.sync();
    expect(ana.has(id)).toBe(false);
  });

  describe("to something that repeats", () => {
    const yoga = {
      ...event("Yoga", "2054-12-28T17:00:00Z", "2054-12-28T18:00:00Z"),
      recurrence: ["RRULE:FREQ=WEEKLY;UNTIL=20550131T225959Z;BYDAY=MO"],
    };
    yoga.start = { ...yoga.start, ...{ timeZone: "Europe/Madrid" } };

    it("adds a series as one item with its rule", async () => {
      await anas.add(yoga);

      const item = await called(ana, "Yoga");
      expect(item.repeat).toBe("FREQ=WEEKLY;BYDAY=MO;UNTIL=20550131");
      expect(isOn(item)).toEqual(["2054-12-28T18:00", "2054-12-28T19:00", "Europe/Madrid"]);
    });

    it("moves and skips single dates", async () => {
      const id = await add(home, "Yoga", { when: at("2054-12-28T18:00"), ...weekly("MO") });

      const moved = event("Yoga", "2055-01-05T18:00:00Z", "2055-01-05T18:30:00Z");
      await anas.change(anas.dateOf("Yoga", "2055-01-04"), moved);
      await bens.remove(bens.dateOf("Yoga", "2055-01-11"));

      await ana.sync();
      expect(ana.occurrences.get(`${id} 2055-01-04`)?.when?.starts).toBe("2055-01-05T19:00");
      expect(ana.occurrences.get(`${id} 2055-01-11`)?.skipped).toBe(true);
      const dates = ["2054-12-28T17:00:00Z", "2055-01-05T18:00:00Z", "2055-01-18T17:00:00Z"];
      expect(anas.dates("Yoga", "2055-01-20")).toEqual(dates);
      expect(bens.dates("Yoga", "2055-01-20")).toEqual(dates);
    });

    it("makes a date with another title an item of its own", async () => {
      const id = await add(home, "Yoga", { when: at("2054-12-28T18:00"), ...weekly("MO") });

      await anas.change(anas.dateOf("Yoga", "2055-01-04"), { summary: "Yoga in the park" });

      const own = await called(ben, "Yoga in the park");
      expect([own.seriesId, own.occurrence, own.parentId]).toEqual([id, "2055-01-04", home]);
      expect(bens.event("Yoga in the park").start.dateTime).toBe("2055-01-04T17:00:00Z");
      expect(bens.dates("Yoga", "2055-01-12")).toHaveLength(3);
    });

    it("deletes a date that's an item of its own for everyone, and keeps the others", async () => {
      const seriesId = await add(home, "Yoga", { when: at("2054-12-28T18:00"), ...weekly("MO") });
      const own = { seriesId, occurrence: "2055-01-04", when: at("2055-01-04T18:00") };
      const ownId = await add(home, "Yoga in the park", own);

      await anas.remove(anas.event("Yoga in the park").id);

      await ana.sync();
      expect([ana.has(ownId), ana.has(seriesId)]).toEqual([false, true]);
      expect(bens.dates("Yoga", "2055-01-12")).toHaveLength(2);
    });

    it("deletes a whole series, with its dates that are items of their own", async () => {
      const when = at("2054-12-28T18:00");
      const seriesId = await add(private_, "Yoga", { when, ...weekly("MO") });
      const own = { seriesId, occurrence: "2055-01-04", when: at("2055-01-04T18:00") };
      const ownId = await add(private_, "Yoga in the park", own);

      fakeGoogle.dropSyncTokens(anas.calendarId);
      await anas.remove(anas.event("Yoga").id);

      await ana.sync();
      expect([ana.has(ownId), ana.has(seriesId)]).toEqual([false, false]);
      expect(anas.sees).toEqual([]);
    });

    it("deletes a series once its last date is deleted", async () => {
      const twice = { repeat: "FREQ=DAILY;COUNT=2", repeatFrom: RepeatFrom.SCHEDULE };
      const id = await add(home, "Fair", { when: at("2054-12-28T18:00"), ...twice });

      await anas.remove(anas.dateOf("Fair", "2054-12-28"));
      await ana.sync();
      expect(ana.has(id)).toBe(true);
      await anas.remove(anas.dateOf("Fair", "2054-12-29"));

      await ana.sync();
      expect(ana.has(id)).toBe(false);
      expect(bens.sees).toEqual([]);
    });

    it("changes the time of every date", async () => {
      const id = await add(home, "Yoga", { when: at("2054-12-28T18:00"), ...weekly("MO") });

      await anas.change(anas.event("Yoga").id, {
        start: { dateTime: "2054-12-30T18:00:00Z", timeZone: "Europe/Madrid" },
        end: { dateTime: "2054-12-30T18:30:00Z", timeZone: "Europe/Madrid" },
        recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=WE"],
      });

      await ana.sync();
      expect(isOn(ana.items.get(id))).toEqual(["2054-12-30T19:00", "", ""]);
      expect(ana.items.get(id)?.repeat).toBe("FREQ=WEEKLY;BYDAY=WE");
      expect(bens.dates("Yoga", "2055-01-08")).toEqual([
        "2054-12-30T18:00:00Z",
        "2055-01-06T18:00:00Z",
      ]);
    });

    it("keeps dates that moved, are skipped or have words of their own when its time changes", async () => {
      const itemId = await add(home, "Yoga", { when: at("2054-12-28T18:00"), ...weekly("MO") });
      const moved = { occurrence: "2055-01-04", when: at("2055-01-05T19:00") };
      await make(
        ana,
        change("occurrenceSet", { itemId, ...moved }),
        change("occurrenceSet", { itemId, occurrence: "2055-01-11", skipped: true }),
      );
      await anas.change(anas.dateOf("Yoga", "2055-01-18"), { summary: "Yoga in the park" });

      const series = anas.events.find(({ recurrence }) => recurrence);
      fakeGoogle.changeEvent(anas.calendarId, series?.id ?? "", {
        start: { dateTime: "2054-12-28T19:00:00Z", timeZone: "Europe/Madrid" },
        end: { dateTime: "2054-12-28T19:30:00Z", timeZone: "Europe/Madrid" },
      });
      await anas.remove(anas.dateOf("Yoga", "2055-01-25"));

      await ana.sync();
      expect(isOn(ana.items.get(itemId))?.[0]).toBe("2054-12-28T20:00");
      expect(ana.occurrences.get(`${itemId} 2055-01-04`)?.when?.starts).toBe("2055-01-05T19:00");
      expect(ana.occurrences.get(`${itemId} 2055-01-11`)?.skipped).toBe(true);
      expect(isOn(await called(ana, "Yoga in the park"))?.[0]).toBe("2055-01-18T18:00");
      for (const account of [anas, bens]) {
        expect(account.event("Yoga in the park").start.dateTime).toBe("2055-01-18T17:00:00Z");
        expect(account.dates("Yoga", "2055-02-03")).toEqual([
          "2054-12-28T19:00:00Z",
          "2055-01-05T18:00:00Z",
          "2055-01-18T17:00:00Z",
          "2055-02-01T19:00:00Z",
        ]);
      }
    });

    it("gives its new title to its dates with words of their own, as Google does", async () => {
      await add(home, "Yoga", { when: at("2054-12-28T18:00"), ...weekly("MO") });
      await anas.change(anas.dateOf("Yoga", "2055-01-04"), { summary: "Yoga in the park" });

      const series = anas.events.find(({ recurrence }) => recurrence);
      await anas.change(series?.id ?? "", { summary: "Pilates" });

      await ana.sync();
      expect([...ana.items.values()].map(({ title }) => title)).not.toContain("Yoga in the park");
      expect(bens.dates("Pilates", "2055-01-12")).toHaveLength(3);
    });

    it.each([
      ["on its page", "a5", 2],
      ["off the rows of its page", "", 0],
    ])("puts what comes after “this and all later ones” beside a series %s", async (...given) => {
      const [, position, rows] = given;
      const when = at("2054-12-28T18:00");
      const bins = { task: true, icon: "trash-can", when, position, ...weekly("MO") };
      await add(home, "Bins", bins);
      const series = anas.event("Bins");

      const until = "RRULE:FREQ=WEEKLY;UNTIL=20550110T225959Z;BYDAY=MO";
      fakeGoogle.changeEvent(anas.calendarId, series.id, { recurrence: [until] });
      const { calendarId } = anas;
      const later = fakeGoogle.addEvent(calendarId, {
        ...event("Bins and glass", "2055-01-11T17:00:00Z", "2055-01-11T17:30:00Z"),
        recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=MO"],
      });
      const calendar = fakeGoogle.calendars.get(calendarId);
      calendar?.events.delete(later.id);
      later.id = `${series.id}_R20550111T170000`;
      later.start.timeZone = "Europe/Madrid";
      calendar?.events.set(later.id, later);
      await readGoogle();

      const item = await called(ben, "Bins and glass");
      expect([item.parentId, item.task, item.icon]).toEqual([home, true, "trash-can"]);
      expect(ben.rowsOf(home)).toHaveLength(rows);
    });

    it("shows the next date of a rule Foyer can't count, and moves on once it's over", async () => {
      const rule = ["RRULE:FREQ=WEEKLY;BYDAY=MO", "EXDATE;TZID=Europe/Madrid:20550104T180000"];
      await anas.add({ ...yoga, recurrence: rule });

      const { id, repeat, when } = await called(ana, "Yoga");
      expect([repeat, when?.starts]).toEqual(["", "2054-12-28T18:00"]);

      passTime(8 * day);
      await work();
      await ana.sync();
      expect(isOn(ana.items.get(id))?.[0]).toBe("2055-01-11T18:00");

      await make(ana, change("itemSetTitle", { itemId: id, title: "Stretching" }));
      expect(anas.event("Stretching").recurrence).toEqual(rule);
    });
  });
});

describe("access to Google", () => {
  it("asks to connect again once Google stops letting Foyer in, and goes on from there", async () => {
    await anas.connect();
    const id = await add(home, "Dinner", { when: at("2054-12-23T20:30") });

    fakeGoogle.revokeAccessOf(anas.subject);
    await make(ana, change("itemSetTitle", { itemId: id, title: "Supper" }));
    expect(ana.googleConnections.get(ana.memberId)?.state).toBe(
      GoogleConnectionState.NEEDS_CONNECTING_AGAIN,
    );
    expect(anas.sees.map(({ title }) => title)).toEqual(["Dinner"]);
    fakeGoogle.changeEvent(anas.calendarId, anas.event("Dinner").id, { description: "At eight" });

    await anas.connect({ timeZone: "America/New_York" });

    await ana.sync();
    expect(ana.googleConnections.get(ana.memberId)?.state).toBe(GoogleConnectionState.CONNECTED);
    expect(ana.items.get(id)?.googleDescription).toBe("At eight");
    expect(anas.sees).toEqual([
      { title: "Supper", from: "2054-12-23T19:30:00Z", to: "2054-12-23T20:00:00Z" },
    ]);
  });

  it("ends when it's turned off, with the calendar, and changes nothing in Foyer", async () => {
    await anas.connect();
    await bens.connect();
    const id = await add(home, "Dinner", { when: at("2054-12-23T20:30") });

    await theStore().turnOffGoogle(ana.memberId);
    await work();

    expect(fakeGoogle.calendarsOf(anas.subject)).toEqual([]);
    expect(fakeGoogle.hasAccess(anas.subject)).toBe(false);
    expect(bens.sees.map(({ title }) => title)).toEqual(["Dinner"]);
    await ana.sync();
    expect(ana.googleConnections.size).toBe(0);
    expect(ana.has(id)).toBe(true);
  });

  it("ends later when Google can't be reached as it's turned off", async () => {
    await anas.connect();
    vi.spyOn(console, "error").mockImplementation(() => {});

    fakeGoogle.down = true;
    await theStore().turnOffGoogle(ana.memberId);
    await work();
    expect(fakeGoogle.hasAccess(anas.subject)).toBe(true);

    fakeGoogle.down = false;
    passTime(10 * minute);
    await work();
    expect(fakeGoogle.hasAccess(anas.subject)).toBe(false);
    expect(fakeGoogle.calendarsOf(anas.subject)).toEqual([]);
  });

  it("isn't ended for a member who turns it on again meanwhile, though the old calendar goes", async () => {
    await anas.connect();
    await add(home, "Dinner", { when: at("2054-12-23T20:30") });
    const old = anas.calendarId;

    await theStore().turnOffGoogle(ana.memberId);
    await anas.connect();

    expect(fakeGoogle.hasAccess(anas.subject)).toBe(true);
    expect(anas.calendarId).not.toBe(old);
    expect(anas.sees.map(({ title }) => title)).toEqual(["Dinner"]);
  });

  describe("whose whole calendar the member deletes", () => {
    let dinner: string;
    let yoga: string;

    beforeEach(async () => {
      await anas.connect();
      await bens.connect();
      dinner = await add(home, "Dinner", { when: at("2054-12-23T20:30") });
      yoga = await add(home, "Yoga", { when: at("2054-12-28T18:00"), ...weekly("MO") });
      const moved = { occurrence: "2055-01-04", when: at("2055-01-05T19:00") };
      await make(ana, change("occurrenceSet", { itemId: yoga, ...moved }));
    });

    it.each([
      ["reads what changed at once", 0, () => {}],
      ["reads everything at once", 0, () => fakeGoogle.dropSyncTokens(anas.calendarId)],
      ["reads it once Google no longer answers for it", 5 * minute, () => {}],
    ])("turns off, and changes nothing in Foyer, when it %s", async (_, later, before) => {
      passTime(15 * minute);
      before();
      fakeGoogle.deleteCalendar(anas.calendarId);
      passTime(later);
      await work();

      await ana.sync();
      expect(ana.googleConnections.has(ana.memberId)).toBe(false);
      expect([ana.has(dinner), ana.has(yoga)]).toEqual([true, true]);
      expect(ana.occurrences.get(`${yoga} 2055-01-04`)?.when?.starts).toBe("2055-01-05T19:00");
      expect(bens.sees.map(({ title }) => title)).toEqual(["Dinner", "Yoga"]);
      expect(fakeGoogle.calendarsOf(anas.subject)).toEqual([]);
    });

    it.each([
      [
        "an event",
        () => change("itemSetTitle", { itemId: dinner, title: "Supper" }),
        () => [bens.sees.map(({ title }) => title), ["Supper", "Yoga"]],
      ],
      [
        "a series",
        () => change("itemSetTitle", { itemId: yoga, title: "Pilates" }),
        () => [bens.sees.map(({ title }) => title), ["Dinner", "Pilates"]],
      ],
      [
        "one date of a series",
        () => change("occurrenceSet", { itemId: yoga, occurrence: "2055-01-04", skipped: true }),
        () => [bens.dates("Yoga", "2055-01-12"), ["2054-12-28T17:00:00Z", "2055-01-11T17:00:00Z"]],
      ],
    ])("turns off, and keeps the change, when it writes %s", async (_, changed, seen) => {
      fakeGoogle.deleteCalendar(anas.calendarId);
      await make(ana, changed());
      await readGoogle();

      await ana.sync();
      expect(ana.googleConnections.has(ana.memberId)).toBe(false);
      expect([ana.has(dinner), ana.has(yoga)]).toEqual([true, true]);
      const [now, wanted] = seen();
      expect(now).toEqual(wanted);
    });

    it("deletes nothing while Google can't say whether the calendar is there", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      fakeGoogle.failingToList = true;
      passTime(15 * minute);
      fakeGoogle.deleteCalendar(anas.calendarId);
      await work();
      await ana.sync();
      expect([ana.has(dinner), ana.has(yoga)]).toEqual([true, true]);

      fakeGoogle.failingToList = false;
      await readGoogle();

      await ana.sync();
      expect(ana.googleConnections.has(ana.memberId)).toBe(false);
      expect([ana.has(dinner), ana.has(yoga)]).toEqual([true, true]);
    });
  });
});

describe("a calendar Google refuses to make", () => {
  const problems: [at: number, words: string][] = [];

  beforeEach(() => {
    problems.length = 0;
    vi.spyOn(console, "error").mockImplementation((words) => {
      problems.push([Date.now(), String(words)]);
    });
    fakeGoogle.refuseCalendars(true);
  });

  const stateOf = async (device: Device) => {
    await device.sync();
    return device.googleConnections.get(device.memberId)?.state;
  };

  it("tells only its member, from the first refused try until it's made", async () => {
    await add(home, "Dinner", { when: at("2054-12-23T20:30") });
    await theStore().connectGoogle(ana.memberId, {
      subject: anas.subject,
      code: fakeGoogle.codeFor(anas.subject, allScopes),
      codeVerifier: "verifier",
      redirectUri: "https://foyer.test/auth/google/callback",
      timeZone: "Europe/Madrid",
    });
    expect(await stateOf(ana)).toBe(GoogleConnectionState.CONNECTED);

    await work();
    expect(await stateOf(ana)).toBe(GoogleConnectionState.CALENDAR_REFUSED);
    expect(await stateOf(ben)).toBeUndefined();

    await readGoogle();
    expect(await stateOf(ana)).toBe(GoogleConnectionState.CALENDAR_REFUSED);

    fakeGoogle.refuseCalendars(false);
    await readGoogle();
    expect(await stateOf(ana)).toBe(GoogleConnectionState.CONNECTED);
    expect(anas.sees.map(({ title }) => title)).toEqual(["Dinner"]);
  });

  it("is asked for less and less often, down to once an hour, with why in the log", async () => {
    await anas.connect();
    const started = Date.now();
    while (Date.now() < started + 5 * 60 * minute) {
      passTime(minute);
      await work();
    }

    const tries = problems.map(([tried]) => (tried - started) / minute);
    expect(tries).toEqual([0, 15, 30, 60, 120, 180, 240, 300]);
    for (const [, words] of problems) {
      expect(words).toContain("403");
      expect(words).toContain("Calendar usage limits exceeded.");
    }
  });

  it("is asked for at once when its member connects again", async () => {
    await anas.connect();
    passTime(2 * day);
    await work();
    fakeGoogle.refuseCalendars(false);

    await anas.connect();

    expect(await stateOf(ana)).toBe(GoogleConnectionState.CONNECTED);
    expect(anas.sees).toEqual([]);
  });

  it("leaves its member's other calendars showing, and kept up to date", async () => {
    const football = fakeGoogle.addOtherCalendar(anas.subject, "Football");
    const match = {
      start: { dateTime: "2054-12-23T10:00:00Z" },
      end: { dateTime: "2054-12-23T11:00:00Z" },
    };
    fakeGoogle.addEvent(football, { summary: "Training", ...match });
    await anas.connect();

    await theStore().showOtherCalendar(ana.memberId, football);
    await work();
    await ana.sync();
    const titles = () => [...ana.otherEvents.values()].map(({ title }) => title).sort();
    expect(titles()).toEqual(["Training"]);

    fakeGoogle.addEvent(football, { summary: "Final", ...match });
    passTime(61 * minute);
    await work();
    await ana.sync();
    expect(titles()).toEqual(["Final", "Training"]);
  });
});

describe("other calendars", () => {
  let work_: string;

  beforeEach(async () => {
    work_ = fakeGoogle.addOtherCalendar(anas.subject, "Work");
    fakeGoogle.addEvent(work_, {
      summary: "Review",
      start: { dateTime: "2054-12-23T10:00:00Z" },
      end: { dateTime: "2054-12-23T11:00:00Z" },
    });
    await anas.connect();
  });

  it("lists every calendar in the account but Foyer's", async () => {
    const listed = await theStore().listOtherCalendars(ana.memberId);

    expect(listed).toEqual([{ id: work_, name: "Work", busyOnly: false, otherCalendarId: null }]);
  });

  it("shows one only to its member, keeps it up to date, and hides it", async () => {
    const shown = await theStore().showOtherCalendar(ana.memberId, work_);
    if (typeof shown === "string") throw new Error(shown);
    await work();
    await Promise.all([ana.sync(), ben.sync()]);

    const titles = () => [...ana.otherEvents.values()].map(({ title }) => title);
    expect([...ana.otherCalendars.values()].map(({ name }) => name)).toEqual(["Work"]);
    expect(titles()).toEqual(["Review"]);
    expect(ben.otherCalendars.size + ben.otherEvents.size).toBe(0);

    const [review] = fakeGoogle.eventsOf(work_);
    fakeGoogle.removeEvent(work_, review?.id ?? "");
    fakeGoogle.addEvent(work_, {
      summary: "Party",
      start: { date: "2054-12-24" },
      end: { date: "2054-12-25" },
    });
    passTime(61 * minute);
    await readGoogle();
    await ana.sync();
    expect(titles()).toEqual(["Party"]);

    await theStore().hideOtherCalendar(ana.memberId, shown.id);
    await ana.sync();
    expect(ana.otherCalendars.size + ana.otherEvents.size).toBe(0);
  });

  it("shows only when someone is busy in a calendar that says no more", async () => {
    const club = fakeGoogle.addOtherCalendar(anas.subject, "Club", { busyOnly: true });
    fakeGoogle.addEvent(club, {
      summary: "Surprise party",
      start: { dateTime: "2054-12-23T10:00:00Z" },
      end: { dateTime: "2054-12-23T11:00:00Z" },
    });

    await theStore().showOtherCalendar(ana.memberId, club);
    await work();
    await ana.sync();

    expect([...ana.otherEvents.values()].map(({ title }) => title)).toEqual(["Busy"]);
  });

  it("isn't read again for each change sent to its member", async () => {
    const eventCount = 200;
    for (let added = 0; added < eventCount; added += 1) {
      fakeGoogle.addEvent(work_, {
        summary: "Standup",
        start: { date: "2054-12-24" },
        end: { date: "2054-12-25" },
      });
    }
    await theStore().showOtherCalendar(ana.memberId, work_);
    await work();
    await ana.sync();
    expect(ana.otherEvents.size).toBeGreaterThan(eventCount);

    const title = "Buy milk";
    await add(home, title, {}, ben);
    const rowsRead = await rowsReadWhile(() => ana.sync());

    expect([...ana.items.values()].map((item) => item.title)).toContain(title);
    expect(rowsRead).toBeLessThan(eventCount);
  });

  it("show in the month for the one who wants them there, until they turn Google Calendar off", async () => {
    const inMonth = async (device: Device) => {
      await device.sync();
      return [...device.googleConnections.values()].map(({ othersInMonth }) => othersInMonth);
    };
    await bens.connect();

    await theStore().setOthersInMonth(ana.memberId, true);
    expect(await inMonth(ana)).toEqual([true]);
    expect(await inMonth(ben)).toEqual([false]);

    await anas.connect();
    expect(await inMonth(ana)).toEqual([true]);

    await theStore().turnOffGoogle(ana.memberId);
    await theStore().setOthersInMonth(ana.memberId, true);
    expect(await inMonth(ana)).toEqual([]);
    await anas.connect();
    expect(await inMonth(ana)).toEqual([false]);
  });

  it("goes once it's gone from the member's account", async () => {
    await theStore().showOtherCalendar(ana.memberId, work_);
    await work();

    fakeGoogle.deleteCalendar(work_);
    passTime(61 * minute);
    await readGoogle();

    await ana.sync();
    expect(ana.otherCalendars.size + ana.otherEvents.size).toBe(0);
  });

  it("can't be listed by someone who isn't connected, or didn't allow it", async () => {
    expect(await theStore().listOtherCalendars(ben.memberId)).toBe("not-allowed");
    await bens.connect({ scope: "openid https://www.googleapis.com/auth/calendar.app.created" });
    expect(await theStore().listOtherCalendars(ben.memberId)).toBe("not-allowed");
  });
});
