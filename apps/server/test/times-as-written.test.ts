import { reset, runInDurableObject } from "cloudflare:test";
import { newId } from "@foyer/shared";
import { RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeGoogle } from "../src/fake-google";
import { migrations } from "../src/migrations";
import { change, checkDevices, type Device, itemCreate, join, makeSpace, theStore } from "./device";
import { Account, readGoogle, work } from "./google";

const storageChange = 16;

const aheadOfRealAlarms = Date.UTC(2054, 11, 22, 9);

const [madrid, london, newYork] = ["Europe/Madrid", "Europe/London", "America/New_York"];

let ana: Device;
let ben: Device;
let anas: Account;
let home: string;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: aheadOfRealAlarms });
  fakeGoogle.reset();
  ana = await join("Ana");
  ben = await join("Ben");
  anas = new Account(ana);
  home = await makeSpace(ana, "Home");
});

afterEach(async () => {
  await work();
  await checkDevices();
  vi.useRealTimers();
  await reset();
});

const at = (starts: string, ends = "", timeZone = "") => ({ starts, ends, timeZone });

const weekly = { repeat: "FREQ=WEEKLY;BYDAY=WE", repeatFrom: RepeatFrom.SCHEDULE };

async function add(title: string, values: Parameters<typeof itemCreate>[2]): Promise<string> {
  const id = newId();
  expect(await ana.make(itemCreate(id, home, { title, ...values }))).toEqual([null]);
  await work();
  return id;
}

async function convert(): Promise<void> {
  await Promise.all([ana.sync(), ben.sync()]);
  await runInDurableObject(theStore(), (_, { storage }) => {
    const converts = migrations[storageChange - 1];
    if (typeof converts !== "function") throw new Error("That storage change isn't a function.");
    storage.transactionSync(() => converts(storage.sql, storage.kv));
  });
  await Promise.all([ana.sync(), ben.sync()]);
}

const whenOf = (id: string, device = ben) => {
  const when = device.items.get(id)?.when;
  return when && [when.starts, when.ends, when.timeZone];
};

describe("the times saved with a time zone before times stayed as written", () => {
  it("stay as written once it's the household's own, on every device", async () => {
    await anas.connect({ timeZone: madrid });
    const dinner = await add("Dinner", {
      when: at("2054-12-23T19:00", "2054-12-23T21:00", madrid),
    });
    const film = await add("Film", { when: at("2054-12-24T18:00") });
    const tree = await add("Buy a tree", { when: at("2054-12-23") });

    await convert();

    expect(whenOf(dinner)).toEqual(["2054-12-23T19:00", "2054-12-23T21:00", ""]);
    expect(whenOf(film)).toEqual(["2054-12-24T18:00", "", ""]);
    expect(whenOf(tree)).toEqual(["2054-12-23", "", ""]);
    expect(whenOf(dinner, ana)).toEqual(whenOf(dinner));
  });

  it("stay as written on the single dates that moved too", async () => {
    await anas.connect({ timeZone: madrid });
    const choir = await add("Choir", { when: at("2054-12-23T19:00", "", madrid), ...weekly });
    const moved = {
      itemId: choir,
      occurrence: "2054-12-30",
      when: at("2054-12-31T20:00", "", madrid),
    };
    expect(await ana.make(change("occurrenceSet", moved))).toEqual([null]);

    await convert();

    expect(whenOf(choir)).toEqual(["2054-12-23T19:00", "", ""]);
    expect([...ben.occurrences.values()]).toMatchObject([
      { occurrence: "2054-12-30", when: at("2054-12-31T20:00") },
    ]);
  });

  it("stay fixed in any other time zone, even when more of them are", async () => {
    await anas.connect({ timeZone: madrid });
    const dinner = await add("Dinner", { when: at("2054-12-23T19:00", "", madrid) });
    const call = await add("Call", { when: at("2054-12-23T09:00", "", newYork) });
    const meeting = await add("Meeting", { when: at("2054-12-24T09:00", "", newYork) });

    await convert();

    expect(whenOf(dinner)).toEqual(["2054-12-23T19:00", "", ""]);
    expect(whenOf(call)).toEqual(["2054-12-23T09:00", "", newYork]);
    expect(whenOf(meeting)).toEqual(["2054-12-24T09:00", "", newYork]);
  });

  it("count another name of the household's time zone as the same", async () => {
    await anas.connect({ timeZone: "Europe/Kyiv" });
    const [old, current] = [
      await add("Dinner", { when: at("2054-12-23T19:00", "", "Europe/Kiev") }),
      await add("Lunch", { when: at("2054-12-24T13:00", "", "Europe/Kyiv") }),
    ];

    await convert();

    expect(whenOf(old)).toEqual(["2054-12-23T19:00", "", ""]);
    expect(whenOf(current)).toEqual(["2054-12-24T13:00", "", ""]);
  });

  it("go by the time zone most of them have when nobody has turned on Google Calendar", async () => {
    const abroad = await add("Museum", { when: at("2054-12-20T11:00", "", london) });
    const dinner = await add("Dinner", { when: at("2054-12-23T19:00", "", madrid) });
    const lunch = await add("Lunch", { when: at("2054-12-24T13:00", "", madrid) });

    await convert();

    expect(whenOf(dinner)).toEqual(["2054-12-23T19:00", "", ""]);
    expect(whenOf(lunch)).toEqual(["2054-12-24T13:00", "", ""]);
    expect(whenOf(abroad)).toEqual(["2054-12-20T11:00", "", london]);
  });

  it("change nothing in Google Calendar, through every change of the clocks", async () => {
    const choir = await add("Choir", {
      when: at("2054-12-23T19:00", "2054-12-23T20:30", madrid),
      ...weekly,
    });
    const moved = {
      itemId: choir,
      occurrence: "2054-12-30",
      when: at("2054-12-31T20:00", "", madrid),
    };
    await ana.make(change("occurrenceSet", moved));
    await add("Dinner", { when: at("2054-12-24T21:00", "", madrid) });
    await anas.connect({ timeZone: madrid });
    await anas.add({
      summary: "Dentist",
      start: { dateTime: "2054-12-28T10:00:00+01:00", timeZone: madrid },
      end: { dateTime: "2054-12-28T10:30:00+01:00", timeZone: madrid },
    });
    await ana.sync();
    const known = [...ana.items.values()].filter(({ when }) => when?.timeZone === madrid);
    expect(known.map(({ title }) => title).sort()).toEqual(["Choir", "Dentist", "Dinner"]);
    const versionOf = () => fakeGoogle.calendars.get(anas.calendarId)?.version;
    const [version, sees] = [versionOf(), anas.sees];
    const dates = anas.dates("Choir", "2055-12-31T00:00:00Z");

    await convert();
    await work();
    fakeGoogle.dropSyncTokens(anas.calendarId);
    await readGoogle();

    expect(versionOf()).toBe(version);
    expect(anas.sees).toEqual(sees);
    expect(anas.dates("Choir", "2055-12-31T00:00:00Z")).toEqual(dates);
    await ana.sync();
    expect([...ana.items.values()].filter(({ when }) => when?.timeZone)).toEqual([]);

    await ana.make(change("itemSetTitle", { itemId: choir, title: "Choir practice" }));
    await work();
    expect(anas.dates("Choir practice", "2055-12-31T00:00:00Z")).toEqual(dates);
  });
});
