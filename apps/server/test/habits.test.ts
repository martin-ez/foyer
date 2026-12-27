import { reset, runInDurableObject } from "cloudflare:test";
import { newId } from "@foyer/shared";
import { type Item, RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeGoogle } from "../src/fake-google";
import {
  type ChangeInit,
  change,
  checkDevices,
  type Device,
  itemCreate,
  join,
  lineCreate,
  makeSpace,
  runAlarm,
  theStore,
} from "./device";
import { Account, passTime, readGoogle, work } from "./google";
import { closeApps, OpenApp, type SignedIn, signIn } from "./open-app";

const day = 24 * 60 * 60 * 1000;
const now = Date.UTC(2054, 11, 22, 9);
const today = "2054-12-22";

const staysInHabits = "Only habits go in Habits, and they stay there.";
const notTask = "A habit isn't a task. It can be ticked every day.";

let alex: Device;
let alexes: SignedIn;
let sam: Device;
let habits: string;
let read: string;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now });
  fakeGoogle.reset();
  alexes = await signIn("member@example.com");
  alex = await join("Alex", alexes.memberId);
  sam = await join("Sam");
  habits = alex.space(SpaceKind.HABITS);
  read = await addHabit("Read");
});

afterEach(async () => {
  await closeApps();
  await work();
  await checkDevices();
  vi.useRealTimers();
  await reset();
});

const habitCreate = (id: string, values: Parameters<typeof itemCreate>[2] = {}, parent = habits) =>
  itemCreate(id, parent, { habit: { colour: "moss" }, ...values });

async function addHabit(title: string, values: Parameters<typeof itemCreate>[2] = {}) {
  const id = newId();
  await does(habitCreate(id, { title, ...values }));
  return id;
}

async function does(...changes: ChangeInit[]): Promise<void> {
  expect(await alex.make(...changes)).toEqual(changes.map(() => null));
  await work();
  await alex.sync();
}

const tick = (itemId: string, occurrence: string, tickId = newId()) =>
  change("itemTick", { tickId, itemId, occurrence, today });

const untick = (itemId: string, occurrence: string) => change("itemUntick", { itemId, occurrence });

const end = (itemId: string, ended = true) => change("habitSetEnded", { itemId, ended });

const remove = (id: string) => change("delete", { id });

const daysOf = (itemId: string, device = alex) =>
  [...device.ticks.values()]
    .filter((each) => each.itemId === itemId)
    .map(({ occurrence }) => occurrence)
    .sort();

const at = (starts: string) => ({ starts, ends: "", timeZone: "" });

const daily = { repeat: "FREQ=DAILY", repeatFrom: RepeatFrom.SCHEDULE };

const datesOf = (item: Item | undefined) => [item?.when?.starts, item?.repeat];

describe("a member's habits", () => {
  it("are only ever sent to them, with their ticks and what's written about them", async () => {
    const line = newId();
    await does(tick(read, today), lineCreate(line, read, "Ten pages"));

    await sam.sync();

    expect(alex.items.get(read)?.habit?.colour).toBe("moss");
    expect(alex.items.get(habits)?.space).toMatchObject({ shared: false, ownerId: alex.memberId });
    expect([habits, read, line].filter((id) => sam.has(id))).toEqual([]);
    expect(sam.ticks.size).toBe(0);
  });

  it("can't be changed by anyone else", async () => {
    expect(
      await sam.make(
        tick(read, today),
        change("habitSetColour", { itemId: read, colour: "plum" }),
        end(read),
        habitCreate(newId()),
      ),
    ).toEqual(Array(4).fill("There's no such item or line."));
  });

  it("are all that goes in Habits, and go nowhere else", async () => {
    const home = await makeSpace(alex, "Home");
    const [door, line] = [newId(), newId()];
    await does(itemCreate(door, home), lineCreate(line, home, "Paint"));

    expect(
      await alex.make(
        itemCreate(newId(), habits),
        lineCreate(newId(), habits, "Stretch"),
        habitCreate(newId(), {}, home),
        habitCreate(newId(), {}, read),
        change("move", { id: door, parentId: habits, position: "V" }),
        change("move", { id: line, parentId: habits, position: "V" }),
        change("move", { id: read, parentId: home, position: "V" }),
      ),
    ).toEqual(Array(7).fill(staysInHabits));
  });

  it("can be put in another order, and what's on their pages moved anywhere", async () => {
    const home = await makeSpace(alex, "Home");
    const stretch = await addHabit("Stretch", { position: "V" });
    const [line, door] = [newId(), newId()];
    await does(lineCreate(line, stretch, "Ten minutes"), itemCreate(door, home));

    await does(
      change("move", { id: read, parentId: habits, position: "a" }),
      change("move", { id: line, parentId: home, position: "V" }),
      change("move", { id: door, parentId: read, position: "V" }),
    );

    expect(alex.rowsOf(habits)).toEqual([stretch, read]);
    expect([alex.lines.get(line)?.parentId, alex.items.get(door)?.parentId]).toEqual([home, read]);
  });

  it("start as habits, never as tasks or already deleted, in a colour Foyer has", async () => {
    const make = (values: Parameters<typeof itemCreate>[2]) => habitCreate(newId(), values);

    expect(
      await alex.make(
        make({ task: true }),
        make({ habit: { colour: "neon" } }),
        make({ habit: { colour: "moss", endedAt: { seconds: 1n, nanos: 0 } } }),
        change("itemSetTask", { itemId: read, task: true }),
        change("habitSetColour", { itemId: read, colour: "neon" }),
        change("habitSetColour", { itemId: habits, colour: "plum" }),
      ),
    ).toEqual([
      notTask,
      "There's no such colour.",
      "A new habit can't be deleted already.",
      notTask,
      "There's no such colour.",
      "That isn't a habit.",
    ]);
  });

  it("keep the colour chosen last, whenever it arrives", async () => {
    await does(change("habitSetColour", { itemId: read, colour: "plum" }));
    await sam.sync();

    await alex.makeAt(now - 1000, change("habitSetColour", { itemId: read, colour: "blue" }));

    await alex.sync();
    expect(alex.items.get(read)?.habit?.colour).toBe("plum");
  });

  it("never turn into text, and go once they're left with no name and no ticks", async () => {
    const [unnamed, unnamedButDone] = [await addHabit(""), await addHabit("")];
    await does(tick(unnamedButDone, today));
    const turn = (itemId: string) => change("itemTurnIntoText", { itemId });

    await does(turn(read), turn(unnamed), turn(unnamedButDone));

    expect([...alex.lines.values()]).toEqual([]);
    expect(alex.rowsOf(habits).sort()).toEqual([read, unnamedButDone].sort());
  });
});

describe("ticking a habit", () => {
  it("is for a day until today, each once, with a date or without", async () => {
    const dated = await addHabit("Stretch", { when: at("2054-12-22T08:00"), ...daily });

    await does(
      ...[read, dated].flatMap((id) => [
        tick(id, "2054-11-03"),
        tick(id, today),
        tick(id, today),
        tick(id, "2054-12-21"),
        untick(id, "2054-12-21"),
      ]),
    );

    for (const id of [read, dated]) expect(daysOf(id)).toEqual(["2054-11-03", today]);
    expect(datesOf(alex.items.get(dated))).toEqual(["2054-12-22T08:00", "FREQ=DAILY"]);
  });

  it("is refused for a day still to come, or for none", async () => {
    const which = "A habit is ticked for a day, so a tick must say which, and today.";

    expect(
      await alex.make(
        tick(read, "2054-12-23"),
        tick(read, ""),
        change("itemTick", { tickId: newId(), itemId: read, occurrence: today }),
      ),
    ).toEqual(["A habit can't be ticked for a day that's still to come.", which, which]);
  });
});

describe("deleting a habit", () => {
  it("ends it, and keeps its name, its colour and its days", async () => {
    const dated = await addHabit("Guitar", {
      when: at("2054-12-22T18:00"),
      icon: "guitar",
      ...daily,
    });
    await does(tick(dated, "2054-12-20"), tick(dated, "2054-12-21"));

    await does(end(dated));

    const guitar = alex.items.get(dated);
    expect(guitar).toMatchObject({ title: "Guitar", icon: "guitar", habit: { colour: "moss" } });
    expect(guitar?.habit?.endedAt?.seconds).toBe(BigInt(now / 1000));
    expect(datesOf(guitar)).toEqual([undefined, ""]);
    expect(daysOf(dated)).toEqual(["2054-12-20", "2054-12-21"]);
  });

  it("isn't undone by a date given before it arrived, and takes a tick made offline", async () => {
    await does(end(read));

    await does(
      change("itemSetWhen", { itemId: read, when: at("2054-12-24") }),
      change("itemSetRepeat", { itemId: read, repeat: "FREQ=DAILY", repeatFrom: 1 }),
      tick(read, "2054-12-21"),
    );

    expect(datesOf(alex.items.get(read))).toEqual([undefined, ""]);
    expect(daysOf(read)).toEqual(["2054-12-21"]);
  });

  it("can be taken back, and the habit started again months later, with all its days", async () => {
    await does(tick(read, "2054-12-21"), end(read), end(read, false));
    expect(alex.items.get(read)?.habit?.endedAt).toBeUndefined();

    await does(end(read));
    vi.setSystemTime(now + 90 * day);
    await runAlarm();
    await does(end(read, false), change("itemSetWhen", { itemId: read, when: at("2055-03-22") }));

    expect(alex.items.get(read)?.habit?.endedAt).toBeUndefined();
    expect(datesOf(alex.items.get(read))).toEqual(["2055-03-22", ""]);
    expect(daysOf(read)).toEqual(["2054-12-21"]);
  });

  it("removes its days too when it goes altogether, for good after 30 days", async () => {
    const [stretch, line] = [await addHabit("Stretch"), newId()];
    await does(tick(read, today), tick(stretch, today), lineCreate(line, read, "Ten pages"));

    await does(remove(read), remove(stretch));
    expect([alex.has(read), alex.ticks.size]).toEqual([false, 0]);
    await does(change("restore", { id: read }));
    expect([alex.items.get(read)?.habit?.colour, daysOf(read)]).toEqual(["moss", [today]]);
    vi.setSystemTime(now + 31 * day);
    await runAlarm();

    expect(await alex.make(change("restore", { id: stretch }))).toEqual([
      "It was deleted too long ago to bring back.",
    ]);
    const kept = await runInDurableObject(theStore(), (_, { storage: { sql } }) =>
      ["habits", "ticks"].map(
        (table) => sql.exec(`SELECT * FROM ${table} WHERE item_id = ?`, stretch).toArray().length,
      ),
    );
    expect(kept).toEqual([0, 0]);
  });
});

describe("words written too late for a habit", () => {
  const sayLate = (itemId: string, title: string) =>
    change("itemSetTitle", { itemId, title, was: "Reading", keptAsId: newId() });

  it("are kept on its page when it was deleted, and in the Inbox when it's gone altogether", async () => {
    const stretch = await addHabit("Stretch");
    await does(tick(read, today), end(read), remove(stretch));

    await does(sayLate(read, "Books"), sayLate(stretch, "Yoga"));

    const kept = [...alex.lines.values()].map(({ text, parentId }) => [text, parentId]);
    expect(kept.sort()).toEqual([
      ["Books", read],
      ["Yoga", alex.space(SpaceKind.INBOX)],
    ]);
    expect(alex.rowsOf(habits)).toEqual([read]);
  });
});

describe("a habit with a time in Google Calendar", () => {
  let mine: Account;

  beforeEach(async () => {
    mine = new Account(alex);
    const theirs = new Account(sam);
    await mine.connect();
    await theirs.connect();
    await does(
      change("itemSetWhen", { itemId: read, when: at("2054-12-23T21:00") }),
      change("itemSetRepeat", { itemId: read, ...daily }),
    );
    expect(theirs.sees).toEqual([]);
  });

  it("is only in its member's own, and stays as it's ticked", async () => {
    await does(tick(read, today));

    expect(mine.sees).toEqual([
      {
        title: "Read",
        from: "2054-12-23T20:00:00Z",
        to: "2054-12-23T20:30:00Z",
        repeats: "RRULE:FREQ=DAILY",
      },
    ]);
  });

  it("loses its date when its event is deleted there, and stays a habit with its days", async () => {
    await does(tick(read, today));

    await mine.remove(mine.event("Read").id);

    await alex.sync();
    expect(datesOf(alex.items.get(read))).toEqual([undefined, ""]);
    expect(alex.items.get(read)?.habit).toMatchObject({ colour: "moss" });
    expect(alex.items.get(read)?.habit?.endedAt).toBeUndefined();
    expect(daysOf(read)).toEqual([today]);
  });

  it("stays one habit when one of its dates is changed there", async () => {
    await mine.change(mine.dateOf("Read", "2054-12-25"), {
      summary: "Read to the kids",
      start: { dateTime: "2054-12-25T19:00:00Z" },
      end: { dateTime: "2054-12-25T19:30:00Z" },
    });

    await alex.sync();
    expect(alex.rowsOf(habits)).toEqual([read]);
    expect([...alex.occurrences.values()].map(({ when }) => when?.starts)).toEqual([
      "2054-12-25T20:00",
    ]);
  });

  describe("changed there from one of its dates on", () => {
    const early = {
      summary: "Read early",
      start: { dateTime: "2054-12-28T08:00:00Z", timeZone: "Europe/Madrid" },
      end: { dateTime: "2054-12-28T08:30:00Z", timeZone: "Europe/Madrid" },
    };
    const earlierDates = {
      title: "Read",
      from: "2054-12-23T20:00:00Z",
      to: "2054-12-23T20:30:00Z",
      repeats: "RRULE:FREQ=DAILY;UNTIL=20541227T225959Z",
    };
    const laterDates = {
      title: "Read early",
      from: "2054-12-28T08:00:00Z",
      to: "2054-12-28T08:30:00Z",
      repeats: "RRULE:FREQ=DAILY",
    };

    const everything = () => ({
      titles: [...alex.items.values()].map(({ title }) => title).sort(),
      read: [alex.items.get(read)?.title, ...datesOf(alex.items.get(read))],
      days: daysOf(read),
    });

    async function changesNothing(changing: () => Promise<unknown>): Promise<void> {
      await alex.sync();
      const before = everything();
      await changing();
      await alex.sync();
      expect(everything()).toEqual(before);
    }

    it("stays one habit with all its days, and leaves the earlier dates as they were", async () => {
      await does(tick(read, "2054-12-21"), tick(read, today));

      await mine.changeFrom("Read", "2054-12-28", early);

      await alex.sync();
      expect(alex.rowsOf(habits)).toEqual([read]);
      expect(alex.items.get(read)).toMatchObject({
        title: "Read early",
        habit: { colour: "moss" },
      });
      expect(datesOf(alex.items.get(read))).toEqual(["2054-12-28T09:00", "FREQ=DAILY"]);
      expect(daysOf(read)).toEqual(["2054-12-21", today]);
      expect(mine.sees).toEqual([earlierDates, laterDates]);
    });

    it("stays one habit when Google sends the earlier dates first", async () => {
      const { calendarId } = mine;
      const later = fakeGoogle.changeFrom(calendarId, mine.dateOf("Read", "2054-12-28"), early);
      fakeGoogle.changeEvent(calendarId, later.id, { description: "Before breakfast" });
      await readGoogle();

      await alex.sync();
      expect(alex.rowsOf(habits)).toEqual([read]);
      expect(everything().read).toEqual(["Read early", "2054-12-28T09:00", "FREQ=DAILY"]);
      expect(mine.sees).toEqual([earlierDates, laterDates]);
    });

    it("stays one habit when its later dates are changed so again", async () => {
      await mine.changeFrom("Read", "2054-12-28", early);

      await mine.changeFrom("Read early", "2054-12-31", { summary: "Read late" });

      await alex.sync();
      expect(alex.rowsOf(habits)).toEqual([read]);
      expect(everything().read).toEqual(["Read late", "2054-12-31T09:00", "FREQ=DAILY"]);
      expect(mine.sees.map(({ title }) => title)).toEqual(["Read", "Read early", "Read late"]);
    });

    it("takes them once nobody is writing its name, which stays as written there", async () => {
      const [phone, laptop] = [await OpenApp.open(alexes), await OpenApp.open(alexes)];
      const writing = phone.write(read);
      fakeGoogle.changeFrom(mine.calendarId, mine.dateOf("Read", "2054-12-28"), early);
      passTime(15 * 60_000);
      writing.type("Read a book", 11);
      await laptop.shows(({ writers }) => {
        expect(writers.get(read)?.typed?.text).toBe("Read a book");
      });

      await runAlarm();
      await alex.sync();
      expect(alex.items.get(read)?.title).toBe("Read");
      writing.leave();
      await phone.sent();
      await readGoogle();

      await alex.sync();
      expect(alex.rowsOf(habits)).toEqual([read]);
      expect(everything().read).toEqual(["Read a book", "2054-12-28T09:00", "FREQ=DAILY"]);
    });

    it("keeps an earlier date that was moved where it was", async () => {
      await mine.change(mine.dateOf("Read", "2054-12-25"), {
        start: { dateTime: "2054-12-25T19:00:00Z" },
        end: { dateTime: "2054-12-25T19:30:00Z" },
      });

      await mine.changeFrom("Read", "2054-12-28", early);

      expect(mine.dates("Read", "2055-01-10")).toEqual([
        "2054-12-23T20:00:00Z",
        "2054-12-24T20:00:00Z",
        "2054-12-25T19:00:00Z",
        "2054-12-26T20:00:00Z",
        "2054-12-27T20:00:00Z",
      ]);
    });

    it("goes on in step with the later dates alone", async () => {
      const { id } = await mine.changeFrom("Read", "2054-12-28", early);

      await does(change("itemSetTitle", { itemId: read, title: "Read a book" }));
      await mine.change(id, {
        start: { dateTime: "2054-12-28T10:00:00Z", timeZone: "Europe/Madrid" },
        end: { dateTime: "2054-12-28T10:30:00Z", timeZone: "Europe/Madrid" },
      });

      await alex.sync();
      expect(everything().read).toEqual(["Read a book", "2054-12-28T11:00", "FREQ=DAILY"]);
      expect(mine.sees.map(({ title, from }) => [title, from])).toEqual([
        ["Read", "2054-12-23T20:00:00Z"],
        ["Read a book", "2054-12-28T10:00:00Z"],
      ]);
    });

    it("loses its date when its later dates are deleted there", async () => {
      const { id } = await mine.changeFrom("Read", "2054-12-28", early);

      await mine.remove(id);

      await alex.sync();
      expect(everything().read).toEqual(["Read early", undefined, ""]);
      expect(mine.sees).toEqual([earlierDates]);
    });

    it.each([
      ["while it has a date", () => []],
      [
        "once it has no date",
        () => [change("itemSetRepeat", { itemId: read }), change("itemSetWhen", { itemId: read })],
      ],
      ["once it's deleted", () => [end(read)]],
      ["once its days are removed too", () => [remove(read)]],
    ])("changes nothing in Foyer when its earlier dates do, %s", async (_, meanwhile) => {
      const series = mine.event("Read").id;
      await mine.changeFrom("Read", "2054-12-28", early);
      await does(tick(read, today), ...meanwhile());

      await changesNothing(() => mine.change(series, { summary: "Read, as before" }));
      await changesNothing(() => mine.remove(mine.dateOf("Read, as before", "2054-12-24")));
      await changesNothing(() =>
        mine.changeFrom("Read, as before", "2054-12-26", { summary: "Old" }),
      );
      await changesNothing(() => mine.change(mine.event("Old").id, { summary: "Older" }));
      await changesNothing(async () => {
        fakeGoogle.dropSyncTokens(mine.calendarId);
        await readGoogle();
      });
      await changesNothing(() => mine.remove(series));
    });
  });

  it("leaves Google once it's deleted", async () => {
    await does(tick(read, today), end(read));

    expect(mine.sees).toEqual([]);
  });
});
