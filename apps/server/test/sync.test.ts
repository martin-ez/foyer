import { reset, runInDurableObject } from "cloudflare:test";
import { newId, picturePath } from "@foyer/shared";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { memoryStorage } from "../../client/src/sync/storage";
import { dailyLiveLimit } from "../src/live";
import { whileMembersAre } from "./backend";
import { type ChangeInit, change, itemCreate, jpeg, lineCreate, theStore } from "./device";
import { closeApps, OpenApp, request, type SignedIn, signIn } from "./open-app";

const minute = 60 * 1000;

let alex: SignedIn;
let sam: SignedIn;
let phone: OpenApp;
let laptop: OpenApp;
let home: string;
let milk: string;

beforeEach(async () => {
  alex = await signIn("member@example.com");
  sam = await signIn("housemate@example.com");
  [phone, laptop] = await Promise.all([OpenApp.open(alex), OpenApp.open(sam)]);
  home = phone.makeSpace("Home");
  milk = newId();
  phone.make(lineCreate(milk, home, "Milk"));
  await phone.sent();
  await laptop.shows(() => expect(laptop.words(home)).toEqual(["Milk"]));
});

afterEach(async () => {
  await closeApps();
  vi.useRealTimers();
  vi.restoreAllMocks();
  await reset();
});

async function bothShow(parentId: string, words: string[]): Promise<void> {
  for (const app of [phone, laptop]) {
    await app.shows(() => expect(app.words(parentId)).toEqual(words));
    await app.sent();
  }
}

function holds(app: OpenApp) {
  const { household, item, line, tick, occurrence, spacePosition } = app.state.rows;
  const sorted = [item, line, tick, occurrence, spacePosition].map((rows) =>
    [...rows].sort(([a], [b]) => (a < b ? -1 : 1)),
  );
  return { paint: household?.paint, sorted };
}

const ticked = (itemId: string) => ({
  tickId: newId(),
  itemId,
  occurrence: "",
  today: "2026-12-22",
});

function inboxOf(app: OpenApp): string {
  const inbox = [...app.state.rows.item.values()].find(
    ({ space }) => space?.kind === SpaceKind.INBOX,
  );
  return inbox?.id ?? "";
}

async function passTime(time: number): Promise<void> {
  for (let passed = 0; passed < time; passed += 1000) {
    vi.advanceTimersByTime(1000);
    await scheduler.wait(2);
  }
}

describe("two devices", () => {
  it("show each other's changes as they're made", async () => {
    const task = newId();
    phone.make(itemCreate(task, home, { title: "Bins", task: true }));
    await bothShow(home, ["Milk", "Bins"]);

    laptop.make(change("itemTick", { tickId: newId(), itemId: task, occurrence: "", today: "" }));
    await phone.shows(({ rows }) => {
      expect([...rows.tick.values()]).toMatchObject([{ itemId: task, doneBy: sam.memberId }]);
    });
  });

  it("show everything in a space from when it's shared", async () => {
    const plans = phone.makeSpace("Plans", false);
    for (const text of ["Paint", "Brushes"]) phone.make(lineCreate(newId(), plans, text));
    await phone.sent();
    laptop.make(lineCreate(newId(), home, "Eggs"));
    await bothShow(home, ["Milk", "Eggs"]);
    expect(laptop.state.rows.item.has(plans)).toBe(false);

    phone.make(change("spaceSetShared", { spaceId: plans, shared: true }));

    await bothShow(plans, ["Paint", "Brushes"]);
  });

  it("tell their listeners of each change, until they stop listening", async () => {
    const seen: string[][] = [];
    const stopListening = laptop.sync.subscribe(() => seen.push(laptop.words(home)));
    phone.make(lineCreate(newId(), home, "Eggs"));
    await laptop.shows(() => expect(laptop.words(home)).toEqual(["Milk", "Eggs"]));
    expect(seen.at(-1)).toEqual(["Milk", "Eggs"]);

    stopListening();
    phone.make(lineCreate(newId(), home, "Bread"));

    await laptop.shows(() => expect(laptop.words(home)).toHaveLength(3));
    expect(seen.at(-1)).toEqual(["Milk", "Eggs"]);
  });

  it("keep a kind of line they don't know when its words change", async () => {
    await runInDurableObject(theStore(), (_, { storage }) => {
      storage.sql.exec("UPDATE lines SET kind = 99, seq = seq + 1000 WHERE id = ?", milk);
      storage.sql.exec("UPDATE household SET last_seq = last_seq + 1000");
    });
    const tablet = await OpenApp.open(sam);
    await tablet.shows(({ rows }) => expect(rows.line.get(milk)?.kind).toBe(99));

    const writing = tablet.write(milk);
    writing.type("Oat milk", 8);
    writing.leave();

    await phone.shows(({ rows }) => {
      expect(rows.line.get(milk)).toMatchObject({ kind: 99, text: "Oat milk" });
    });
  });

  it("start over when the store is replaced, and still send what they hadn't", async () => {
    phone.goOffline();
    phone.make(lineCreate(newId(), inboxOf(phone), "Eggs"));
    await runInDurableObject(theStore(), (_, { storage }) => {
      storage.sql.exec("UPDATE household SET generation = ?, last_seq = 100", newId());
      storage.sql.exec("DELETE FROM lines");
    });

    phone.goOnline();

    await phone.sent();
    expect(phone.words(home)).toEqual([]);
    expect(phone.words(inboxOf(phone))).toEqual(["Eggs"]);
  });
});

describe("a change the household refuses", () => {
  it("is taken back, and said why, with the rest of what was done at once", async () => {
    const eggs = newId();

    phone.make(lineCreate(eggs, home, "Eggs"), change("paintSet", { paint: { strength: 2 } }));
    expect(phone.words(home)).toEqual(["Milk", "Eggs"]);

    await phone.sent();
    expect(phone.words(home)).toEqual(["Milk"]);
    expect(phone.refused).toHaveLength(2);
  });
});

describe("something that's gone", () => {
  it("is told with who deleted it, and without anyone when it went out of sight", async () => {
    const [bread, plans] = [newId(), newId()];
    phone.make(lineCreate(bread, home, "Bread"));
    phone.make(itemCreate(plans, home, { title: "Plans" }));
    await phone.sent();
    await laptop.shows(() => expect(laptop.words(home)).toHaveLength(3));
    const mine = phone.makeSpace("Mine", false);
    phone.make(change("delete", { id: bread }));
    phone.make(change("move", { id: plans, parentId: mine, position: "a" }));
    await laptop.shows(() => expect(laptop.words(home)).toEqual(["Milk"]));
    expect(laptop.gone).toEqual([
      [bread, alex.memberId],
      [plans, ""],
    ]);
  });
});

describe("writing in a line", () => {
  it("can start before the connection is open, but not once it's lost", async () => {
    const disk = memoryStorage();
    const before = await OpenApp.open(alex, { disk });
    await before.close();
    const app = await OpenApp.open(alex, { disk });
    expect(app.state.connection).toBe("opening");
    expect(app.sync.canWrite(milk)).toBe(true);
    await app.sent();
    app.goOffline();
    expect(app.sync.canWrite(milk)).toBe(false);
  });

  it("keeps the spaces around a title while it's typed, though the household trims it", async () => {
    const shop = newId();
    phone.make(itemCreate(shop, home, { title: "Shop" }));
    const writing = phone.write(shop);
    writing.type("Shop ", 5);
    writing.save();
    await phone.sent();
    expect(phone.state.rows.item.get(shop)?.title).toBe("Shop");
    expect(phone.state.writing?.text).toBe("Shop ");
    writing.leave();
  });

  it("shows the words and the caret to others, who can't write there", async () => {
    const writing = phone.write(milk);
    writing.type("Oat milk", 3);

    await laptop.shows(({ writers }) => {
      const typed = { text: "Oat milk", caret: 3 };
      expect(writers.get(milk)).toMatchObject({ memberId: alex.memberId, typed });
    });
    expect(laptop.sync.write(milk)).toBeNull();
    expect(laptop.words(home)).toEqual(["Milk"]);

    writing.leave();
    await bothShow(home, ["Oat milk"]);
    await laptop.shows(({ writers }) => expect(writers.size).toBe(0));
    laptop.write(milk).leave();
  });

  it("leaves ticking, moving and opening it to everyone", async () => {
    const [bins, garden] = [newId(), newId()];
    phone.make(itemCreate(bins, home, { title: "Bins", task: true }));
    phone.make(itemCreate(garden, home, { title: "Garden" }));
    await bothShow(home, ["Milk", "Bins", "Garden"]);
    const writing = phone.write(bins);
    writing.type("Bins out", 8);
    await laptop.shows(({ writers }) => expect(writers.has(bins)).toBe(true));

    laptop.make(change("itemTick", { tickId: newId(), itemId: bins, occurrence: "", today: "" }));
    laptop.make(change("move", { id: bins, parentId: garden }));
    writing.leave();

    await bothShow(garden, ["Bins out"]);
    expect(phone.state.rows.tick.size).toBe(1);
  });

  it("makes someone else's deleting it wait until it's left", async () => {
    const writing = phone.write(milk);
    writing.type("Oat milk", 8);
    await laptop.shows(({ writers }) => expect(writers.has(milk)).toBe(true));

    laptop.make(change("delete", { id: milk }));
    laptop.make(lineCreate(newId(), home, "Eggs"));
    await phone.shows(() => expect(phone.words(home)).toEqual(["Milk", "Eggs"]));
    await laptop.shows(({ waiting }) => expect(waiting.count).toBe(1));
    expect(laptop.words(home)).toEqual(["Milk", "Eggs"]);

    writing.leave();
    await bothShow(home, ["Eggs"]);
  });

  it("lets someone take back a deletion that waits", async () => {
    const writing = phone.write(milk);
    await laptop.shows(({ writers }) => expect(writers.has(milk)).toBe(true));
    laptop.make(change("delete", { id: milk }));
    expect(laptop.words(home)).toEqual([]);
    await laptop.shows(() => expect(laptop.words(home)).toEqual(["Milk"]));

    laptop.make(change("restore", { id: milk }));
    writing.leave();

    expect(laptop.state.waiting.count).toBe(0);
    await bothShow(home, ["Milk"]);
  });

  it("holds it for the device, not the member", async () => {
    const tablet = await OpenApp.open(alex);
    const writing = phone.write(milk);
    writing.type("Oat milk", 8);

    await tablet.shows(({ writers }) => expect(writers.has(milk)).toBe(true));
    expect(tablet.sync.write(milk)).toBeNull();
  });

  it("tells nobody who can't see the line", async () => {
    const diary = newId();
    phone.make(lineCreate(diary, inboxOf(phone), "Dear diary"));
    await phone.sent();
    phone.write(diary).type("Dear diary, hello", 17);
    await phone.sent();
    phone.write(milk).type("Milk!", 5);

    await laptop.shows(({ writers }) => expect([...writers.keys()]).toEqual([milk]));
  });

  it("frees it after a minute without typing, keeping what was typed", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"], now: Date.now() });
    const writing = phone.write(milk);
    writing.type("Oat milk", 8);
    await laptop.shows(({ writers }) => expect(writers.has(milk)).toBe(true));

    vi.advanceTimersByTime(minute / 2);
    writing.type("Oat milk, two", 13);
    vi.advanceTimersByTime(minute - 1000);
    await bothShow(home, ["Oat milk, two"]);
    expect(laptop.sync.write(milk)).toBeNull();

    vi.advanceTimersByTime(2000);
    await laptop.shows(({ writers }) => expect(writers.size).toBe(0));
    const theirs = laptop.write(milk);
    theirs.type("Oat milk, three", 15);
    theirs.leave();
    await phone.shows(({ writing: mine }) => expect(mine?.text).toBe("Oat milk, three"));
  });

  it("saves after a second's pause, and every 10 seconds without one", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"], now: Date.now() });
    const writing = phone.write(milk);
    writing.type("Oat", 3);
    vi.advanceTimersByTime(900);
    expect(phone.words(home)).toEqual(["Milk"]);
    vi.advanceTimersByTime(100);
    expect(phone.words(home)).toEqual(["Oat"]);

    for (let letters = 1; letters <= 20; letters += 1) {
      writing.type("a".repeat(letters), letters);
      vi.advanceTimersByTime(500);
    }

    expect(phone.words(home)).toEqual(["a".repeat(20)]);
  });

  it("sends nothing as it's typed while nobody else could see it", async () => {
    const plans = phone.makeSpace("Plans", false);
    const paint = newId();
    phone.make(lineCreate(paint, plans, "Paint"));
    await phone.sent();
    const { liveUpdates: before } = await theStore().ownUse();

    const writing = phone.write(paint);
    writing.type("Paint, white", 12);
    writing.leave();

    await phone.sent();
    expect((await theStore().ownUse()).liveUpdates - before).toBe(1);
  });

  it("shows the words once they're saved after the day's limit of live updates", async () => {
    await runInDurableObject(theStore(), (_, { storage }) => {
      const day = new Date().toISOString().slice(0, 10);
      storage.sql.exec("INSERT INTO live_updates VALUES (?, ?)", day, dailyLiveLimit);
    });
    const tablet = await OpenApp.open(alex);
    await tablet.shows(() => expect(tablet.words(home)).toEqual(["Milk"]));

    const writing = tablet.write(milk);
    writing.type("Oat milk", 8);
    await laptop.shows(({ writers }) => expect(writers.has(milk)).toBe(true));
    expect(laptop.state.writers.get(milk)?.typed).toBeNull();
    writing.leave();

    await laptop.shows(() => expect(laptop.words(home)).toEqual(["Oat milk"]));
  });

  it("saves what was typed as soon as the app is out of sight", async () => {
    phone.write(milk).type("Oat milk", 8);

    phone.sync.setInSight(false);

    expect(phone.words(home)).toEqual(["Oat milk"]);
    await laptop.shows(() => expect(laptop.words(home)).toEqual(["Oat milk"]));
  });

  it("goes on after the connection drops, with the line still held", async () => {
    const writing = phone.write(milk);
    writing.type("Oat", 3);
    await laptop.shows(({ writers }) => expect(writers.has(milk)).toBe(true));
    phone.goOffline();
    writing.type("Oat milk", 8);

    phone.goOnline();
    await phone.sent();
    await laptop.shows(({ writers }) => expect(writers.has(milk)).toBe(true));
    writing.type("Oat milk, two", 13);
    writing.leave();

    await bothShow(home, ["Oat milk, two"]);
  });

  it("can go on for 10 seconds once the connection is lost, but only in that line", async () => {
    const eggs = newId();
    phone.make(lineCreate(eggs, home, "Eggs"));
    await phone.sent();
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"], now: Date.now() });
    phone.write(milk);
    phone.goOffline();
    expect(phone.sync.canWrite(eggs)).toBe(false);

    vi.advanceTimersByTime(9_999);
    expect(phone.state).toMatchObject({ connection: "lost", staysOpen: milk });
    expect(phone.sync.canWrite(milk)).toBe(true);

    const told: (string | null)[] = [];
    phone.sync.subscribe(() => told.push(phone.state.staysOpen));
    vi.advanceTimersByTime(1);
    expect(told).toEqual([null]);
    expect(phone.sync.canWrite(milk)).toBe(false);
  });

  it("lets other changes to its words be made while it stays open, and no longer", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"], now: Date.now() });
    const says = (text: string) => change("lineSetText", { lineId: milk, text });
    phone.write(milk).leave();
    phone.goOffline();
    expect(phone.make(says("Oat milk"))).toBe(false);

    phone.goOnline();
    await phone.sent();
    phone.write(milk);
    phone.goOffline();
    expect(phone.make(says("Oat milk"))).toBe(true);
    vi.advanceTimersByTime(10_000);
    expect(phone.make(says("Whole milk"))).toBe(false);

    phone.goOnline();
    await bothShow(home, ["Oat milk"]);
  });

  it("has the 10 seconds again each time the connection drops", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"], now: Date.now() });
    phone.write(milk);
    for (let drops = 0; drops < 2; drops += 1) {
      phone.goOffline();
      vi.advanceTimersByTime(9_000);
      expect(phone.sync.canWrite(milk)).toBe(true);
      phone.goOnline();
      await phone.sent();
    }
  });
});

describe("without a connection", () => {
  it("sends what was done in order once it's back", async () => {
    const [bins, eggs] = [newId(), newId()];
    phone.make(itemCreate(bins, home, { title: "Bins", task: true }));
    await phone.sent();
    phone.goOffline();

    phone.make(change("itemTick", { tickId: newId(), itemId: bins, occurrence: "", today: "" }));
    phone.make(change("move", { id: bins, parentId: home, position: "1" }));
    phone.make(lineCreate(eggs, home, "Eggs"));
    const writing = phone.write(eggs);
    writing.type("Six eggs", 8);
    writing.leave();
    expect(phone.words(home)).toEqual(["Bins", "Milk", "Six eggs"]);
    expect(phone.state.waiting.count).toBe(3);

    phone.goOnline();
    await bothShow(home, ["Bins", "Milk", "Six eggs"]);
    await laptop.shows(({ rows }) => expect(rows.tick.size).toBe(1));
    expect(phone.refused).toEqual([]);
  });

  it.each<[string, (ids: { bins: string; garden: string }) => ChangeInit[]]>([
    [
      "making an item, a line and a space",
      ({ bins }) => {
        const spaceId = newId();
        return [
          itemCreate(newId(), bins, { title: " Glass ", task: true }),
          itemCreate(newId(), bins, { title: "Party", when: { starts: "2026-12-24" } }),
          lineCreate(newId(), bins, "Behind the shed", { kind: LineKind.BULLET }),
          change("spaceCreate", { spaceId, name: " Trips ", colour: "teal" }),
          lineCreate(newId(), spaceId, "Porto"),
        ];
      },
    ],
    [
      "ticking a task that repeats",
      ({ bins }) => [
        change("itemSetWhen", { itemId: bins, when: { starts: "2026-12-21" } }),
        change("itemSetRepeat", { itemId: bins, repeat: "FREQ=WEEKLY", repeatFrom: 1 }),
        change("itemTick", { ...ticked(bins), occurrence: "2026-12-21", today: "2026-12-22" }),
      ],
    ],
    [
      "ticking and unticking one that doesn't",
      ({ bins, garden }) => [
        change("itemSetTask", { itemId: garden, task: true }),
        change("itemTick", ticked(garden)),
        change("itemTick", ticked(bins)),
        change("itemSetIcon", { itemId: bins, icon: "leaf" }),
        change("itemUntick", { itemId: bins, occurrence: "" }),
      ],
    ],
    [
      "putting a date on something, and taking it off",
      ({ bins }) => [
        change("itemSetWhen", { itemId: bins, when: { starts: "2026-12-24" } }),
        change("itemSetWhen", { itemId: bins }),
      ],
    ],
    [
      "moving an item with what's in it",
      ({ bins, garden }) => [
        lineCreate(newId(), bins, "Behind the shed"),
        change("move", { id: bins, parentId: garden }),
        change("move", { id: garden, parentId: inboxOf(phone) }),
      ],
    ],
    [
      "deleting an item with what's in it",
      ({ bins }) => [
        lineCreate(newId(), bins, "Behind the shed"),
        change("itemTick", ticked(bins)),
        change("delete", { id: bins }),
      ],
    ],
    [
      "turning a line into an item, or into another kind",
      ({ garden }) => {
        const line = newId();
        return [
          change("lineTurnIntoItem", { lineId: milk, title: "Oat milk", task: true }),
          lineCreate(line, garden, "Seeds"),
          change("lineSetKind", { lineId: line, kind: LineKind.HEADING }),
        ];
      },
    ],
    [
      "ticking a task again and again until its dates run out, and unticking the last",
      ({ bins }) => [
        change("itemSetWhen", { itemId: bins, when: { starts: "2026-12-22" } }),
        change("itemSetRepeat", { itemId: bins, repeat: "FREQ=DAILY;COUNT=3", repeatFrom: 1 }),
        change("itemTick", { ...ticked(bins), occurrence: "2026-12-22" }),
        change("itemTick", { ...ticked(bins), occurrence: "2026-12-23", today: "2026-12-23" }),
        change("itemUntick", { itemId: bins, occurrence: "2026-12-22" }),
        change("itemTick", { ...ticked(bins), occurrence: "2026-12-24", today: "2026-12-24" }),
      ],
    ],
    [
      "moving, skipping and putting back single dates",
      ({ garden }) => [
        change("itemSetWhen", { itemId: garden, when: { starts: "2026-12-22" } }),
        change("itemSetRepeat", { itemId: garden, repeat: "FREQ=WEEKLY", repeatFrom: 1 }),
        change("occurrenceSet", {
          itemId: garden,
          occurrence: "2026-12-29",
          when: { starts: "2026-12-30" },
        }),
        change("occurrenceSet", { itemId: garden, occurrence: "2027-01-05", skipped: true }),
        change("occurrenceSet", { itemId: garden, occurrence: "2027-01-05" }),
      ],
    ],
    [
      "making one date an item of its own, and deleting what it's a date of",
      ({ garden }) => {
        const own = { seriesId: garden, occurrence: "2026-12-29" };
        return [
          change("itemSetWhen", { itemId: garden, when: { starts: "2026-12-22" } }),
          change("itemSetRepeat", { itemId: garden, repeat: "FREQ=WEEKLY", repeatFrom: 1 }),
          itemCreate(newId(), home, { title: "Prune", when: { starts: "2026-12-29" }, ...own }),
          change("delete", { id: garden }),
        ];
      },
    ],
    [
      "putting a space away, and changing the paint",
      () => [
        change("paintSet", { paint: { strength: 0.5, grain: 0, rims: 1 } }),
        change("paintSet", { paint: { strength: 0.5, edges: 0.2, colours: 1, variety: 0 } }),
        change("spaceSetArchived", { spaceId: home, archived: true }),
      ],
    ],
    [
      "changing how a space looks",
      ({ garden }) => [
        change("spaceSetColour", { spaceId: home, colour: "teal" }),
        change("spaceSetShowDone", { spaceId: home, showDone: true }),
        change("spaceSetPosition", { spaceId: home, position: "V" }),
        change("delete", { id: garden }),
      ],
    ],
  ])("shows %s as the household then makes it", async (_, changes) => {
    const [bins, garden] = [newId(), newId()];
    phone.make(itemCreate(bins, home, { title: "Bins", task: true }));
    phone.make(itemCreate(garden, home, { title: "Garden" }));
    await phone.sent();
    phone.goOffline();

    for (const each of changes({ bins, garden })) expect(phone.make(each)).toBe(true);
    const foreseen = holds(phone);
    phone.goOnline();
    await phone.sent();

    expect(phone.refused).toEqual([]);
    expect(holds(phone)).toEqual(foreseen);
    const fresh = await OpenApp.open(alex);
    await fresh.shows(() => expect(holds(fresh)).toEqual(foreseen));
  });

  it("leaves words already there, the Budget's plan and sharing for later", async () => {
    const plans = phone.makeSpace("Plans", false);
    await phone.sent();
    const budget = [...phone.state.rows.item.values()].find(
      ({ space }) => space?.kind === SpaceKind.BUDGET,
    );
    phone.goOffline();

    expect(phone.sync.write(milk)).toBeNull();
    for (const refused of [
      change("lineSetText", { lineId: milk, text: "Oat milk" }),
      change("itemSetTitle", { itemId: home, title: "House" }),
      change("spaceSetShared", { spaceId: plans, shared: true }),
      itemCreate(newId(), budget?.id ?? "", { budget: { kind: 1, amount: 100n } }),
    ]) {
      expect(phone.make(refused)).toBe(false);
    }
    expect(phone.state.waiting.count).toBe(0);
  });

  it("forgets a line that's deleted before it was sent", async () => {
    phone.goOffline();
    const eggs = newId();
    phone.make(lineCreate(eggs, home, "Eggs"));
    phone.make(change("delete", { id: eggs }));

    expect(phone.state.waiting.count).toBe(0);
    expect(phone.words(home)).toEqual(["Milk"]);
  });

  it("makes a line again when its deletion is undone before either was sent", async () => {
    phone.goOffline();
    const eggs = newId();
    phone.make(lineCreate(eggs, home, "Eggs"));
    phone.make(change("delete", { id: eggs }));

    phone.make(change("restore", { id: eggs }));

    expect(phone.words(home)).toEqual(["Milk", "Eggs"]);
    phone.goOnline();
    await bothShow(home, ["Milk", "Eggs"]);
    expect(phone.refused).toEqual([]);
  });

  it("shows what was deleted again as soon as it's undone", async () => {
    const [trip, ticket] = [newId(), newId()];
    phone.make(itemCreate(trip, home, { title: "Trip" }));
    phone.make(lineCreate(ticket, trip, "Ticket"));
    await phone.sent();
    phone.goOffline();
    phone.make(change("delete", { id: trip }));
    expect(phone.words(trip)).toEqual([]);

    phone.make(change("restore", { id: trip }));

    expect(phone.words(home)).toEqual(["Milk", "Trip"]);
    expect(phone.words(trip)).toEqual(["Ticket"]);
    phone.goOnline();
    await bothShow(trip, ["Ticket"]);
  });

  it("forgets a tick that's taken back before it was sent", async () => {
    const bins = newId();
    phone.make(itemCreate(bins, home, { title: "Bins", task: true }));
    await phone.sent();
    phone.goOffline();
    phone.make(change("itemTick", ticked(bins)));
    expect(phone.state.waiting.count).toBe(1);

    phone.make(change("itemUntick", { itemId: bins, occurrence: "" }));

    expect(phone.state.waiting.count).toBe(0);
    expect(phone.state.rows.tick.size).toBe(0);
  });

  it("changes the title of what was added as part of adding it", async () => {
    phone.goOffline();
    const [spaceId, trip] = [newId(), newId()];
    phone.make(change("spaceCreate", { spaceId, name: "Trips", colour: "teal" }));
    phone.make(itemCreate(trip, spaceId, { title: "Trip" }));

    phone.make(change("itemSetTitle", { itemId: spaceId, title: "Travel" }));
    const writing = phone.write(trip);
    writing.type("Porto", 5);
    writing.leave();

    expect(phone.state.waiting.count).toBe(2);
    phone.goOnline();
    await phone.sent();
    expect(phone.state.rows.item.get(spaceId)?.title).toBe("Travel");
    expect(phone.words(spaceId)).toEqual(["Porto"]);
  });

  it("keeps a date that became an item, whatever then happens to what it's a date of", async () => {
    phone.goOffline();
    const [swimming, own] = [newId(), newId()];
    const when = { starts: "2026-12-22" };
    phone.make(
      itemCreate(swimming, home, { title: "Swim", when, repeat: "FREQ=WEEKLY", repeatFrom: 1 }),
    );
    const oneDate = { seriesId: swimming, occurrence: "2026-12-29" };
    phone.make(
      itemCreate(own, home, { title: "Race", when: { starts: "2026-12-29" }, ...oneDate }),
    );

    phone.make(change("itemSetTitle", { itemId: swimming, title: "Swimming" }));
    const title = (app: OpenApp, id: string) => app.state.rows.item.get(id)?.title;
    expect([swimming, own].map((id) => title(phone, id))).toEqual(["Swimming", "Race"]);
    phone.make(change("delete", { id: swimming }));

    phone.goOnline();
    await phone.sent();
    expect(phone.refused).toEqual([]);
    await laptop.shows(() => expect(title(laptop, own)).toBe("Race"));
    expect(title(laptop, swimming)).toBeUndefined();
  });

  it("skips a date for good when the item it became is deleted before it's sent", async () => {
    const swimming = newId();
    const when = { starts: "2026-12-22" };
    phone.make(
      itemCreate(swimming, home, { title: "Swim", when, repeat: "FREQ=WEEKLY", repeatFrom: 1 }),
    );
    await phone.sent();
    phone.goOffline();
    const own = newId();
    const oneDate = { seriesId: swimming, occurrence: "2026-12-29" };
    phone.make(
      itemCreate(own, home, { title: "Race", when: { starts: "2026-12-29" }, ...oneDate }),
    );

    phone.make(change("delete", { id: own }));

    phone.goOnline();
    await phone.sent();
    await laptop.shows(({ rows }) =>
      expect([...rows.occurrence.values()]).toMatchObject([
        { itemId: swimming, occurrence: "2026-12-29", skipped: true },
      ]),
    );
  });

  it("sends a long day's worth in the order it was done", async () => {
    phone.goOffline();
    const lines = Array.from({ length: 120 }, (_, index) => `Line ${index}`);
    for (const text of lines) phone.make(lineCreate(newId(), home, text));
    expect(phone.state.waiting.count).toBe(120);

    phone.goOnline();

    await bothShow(home, ["Milk", ...lines]);
  });

  it("takes the last change when two people moved the same line", async () => {
    const eggs = newId();
    phone.make(lineCreate(eggs, home, "Eggs"));
    await bothShow(home, ["Milk", "Eggs"]);
    phone.goOffline();
    phone.make(change("move", { id: milk, parentId: home, position: "zz" }));
    await scheduler.wait(2);
    laptop.make(change("move", { id: milk, parentId: home, position: "1" }));
    await laptop.sent();

    phone.goOnline();

    await bothShow(home, ["Milk", "Eggs"]);
  });

  it("still has everything, and what waited, when the app opens again", async () => {
    const disk = memoryStorage();
    const before = await OpenApp.open(alex, { disk });
    await before.shows(() => expect(before.words(home)).toEqual(["Milk"]));
    before.goOffline();
    before.make(lineCreate(newId(), home, "Eggs"));
    await before.close();

    const offline = await OpenApp.open(alex, { disk, connected: false });
    expect(offline.words(home)).toEqual(["Milk", "Eggs"]);
    expect(offline.state.waiting.count).toBe(1);
    offline.make(lineCreate(newId(), home, "Bread"));
    offline.goOnline();

    await offline.sent();
    await bothShow(home, ["Milk", "Eggs", "Bread"]);
  });

  it("makes something only once when its answer was lost", async () => {
    const disk = memoryStorage();
    const before = await OpenApp.open(alex, { disk });
    await before.shows(() => expect(before.words(home)).toEqual(["Milk"]));
    before.loseAnswers();
    before.make(lineCreate(newId(), home, "Eggs"));
    await laptop.shows(() => expect(laptop.words(home)).toEqual(["Milk", "Eggs"]));
    expect(before.state.waiting.count).toBe(1);
    await before.close();

    const after = await OpenApp.open(alex, { disk });

    await after.sent();
    expect(after.refused).toEqual([]);
    await bothShow(home, ["Milk", "Eggs"]);
  });
});

describe("words typed when the connection dropped", () => {
  async function typeAndDrop(id: string, text: string) {
    const writing = phone.write(id);
    writing.type(text, text.length);
    await phone.shows(({ writers }) => expect(writers.size).toBe(0));
    phone.goOffline();
    return writing;
  }

  it("are kept under the line when someone changed it since", async () => {
    const eggs = newId();
    phone.make(lineCreate(eggs, home, "Eggs"));
    await bothShow(home, ["Milk", "Eggs"]);
    const writing = await typeAndDrop(milk, "Oat");
    writing.type("Oat milk", 8);
    await laptop.shows(({ writers }) => expect(writers.size).toBe(0));
    const theirs = laptop.write(milk);
    theirs.type("Whole milk", 10);
    theirs.leave();
    await laptop.sent();

    phone.goOnline();
    await bothShow(home, ["Whole milk", "Oat milk", "Eggs"]);

    writing.type("Oat milk, two", 13);
    writing.leave();
    await bothShow(home, ["Whole milk", "Oat milk, two", "Eggs"]);
  });

  it("are kept inside the item when they were its title", async () => {
    const [trip, tickets] = [newId(), newId()];
    phone.make(itemCreate(trip, home, { title: "Trip" }));
    phone.make(lineCreate(tickets, trip, "Tickets"));
    await bothShow(trip, ["Tickets"]);
    const writing = await typeAndDrop(trip, "Trip to *Porto*");
    laptop.make(change("itemSetTitle", { itemId: trip, title: "Holiday" }));
    await laptop.sent();
    writing.leave();

    phone.goOnline();

    await bothShow(trip, ["Trip to \\*Porto\\*", "Tickets"]);
    expect(phone.words(home)).toEqual(["Milk", "Holiday"]);
  });

  it("are kept where the line was when it was deleted", async () => {
    phone.make(lineCreate(newId(), home, "Eggs"));
    await bothShow(home, ["Milk", "Eggs"]);
    const writing = await typeAndDrop(milk, "Oat milk");
    await laptop.shows(({ writers }) => expect(writers.size).toBe(0));
    laptop.make(change("delete", { id: milk }));
    await laptop.sent();
    writing.leave();

    phone.goOnline();

    await bothShow(home, ["Oat milk", "Eggs"]);
  });

  it("are kept in the Inbox when the line's document is gone too", async () => {
    const [trip, tickets] = [newId(), newId()];
    phone.make(itemCreate(trip, home, { title: "Trip" }));
    phone.make(lineCreate(tickets, trip, "Tickets"));
    await bothShow(trip, ["Tickets"]);
    const writing = await typeAndDrop(tickets, "Tickets for two");
    await laptop.shows(({ writers }) => expect(writers.size).toBe(0));
    laptop.make(change("delete", { id: trip }));
    await laptop.sent();
    writing.leave();

    phone.goOnline();

    await phone.shows(() => expect(phone.words(inboxOf(phone))).toEqual(["Tickets for two"]));
  });
});

describe("a picture", () => {
  const size = { width: 1600, height: 1200 };
  const files = () => ({
    pictureId: newId(),
    picture: jpeg(size.width, size.height),
    thumbnail: jpeg(512, 384),
  });
  const lineOf = (pictureId: string, id = newId()) =>
    lineCreate(id, home, "The view", {
      kind: LineKind.PICTURE,
      picture: { pictureId, ...size },
    });
  const seenBy = async ({ token }: SignedIn, pictureId: string) =>
    (await request(picturePath(pictureId, "picture"), token)).status;

  it("is sent before its line, which others see with its files there", async () => {
    const picture = files();

    phone.makePicture(picture, lineOf(picture.pictureId));
    expect(phone.state.pictures.get(picture.pictureId)).toBe("sending");
    expect(phone.words(home)).toEqual(["Milk", "The view"]);

    await bothShow(home, ["Milk", "The view"]);
    expect(phone.state.pictures.size).toBe(0);
    expect(await seenBy(sam, picture.pictureId)).toBe(200);
  });

  it("waits without a connection with its files, across a restart", async () => {
    const disk = memoryStorage();
    const before = await OpenApp.open(alex, { disk });
    await before.shows(() => expect(before.words(home)).toEqual(["Milk"]));
    before.goOffline();
    const picture = files();
    before.makePicture(picture, lineOf(picture.pictureId));
    before.make(lineCreate(newId(), home, "Eggs"));
    await before.close();

    const after = await OpenApp.open(alex, { disk, connected: false });
    expect(after.state.pictures.get(picture.pictureId)).toBe("waiting");
    expect(await after.sync.pictureFiles(picture.pictureId)).toMatchObject(picture);
    after.goOnline();

    await after.sent();
    await bothShow(home, ["Milk", "Eggs", "The view"]);
    expect(await seenBy(sam, picture.pictureId)).toBe(200);
  });

  it("that can't be sent holds back only its own line, and goes once it's tried again", async () => {
    const picture = files();
    phone.failUploads = true;
    phone.makePicture(picture, lineOf(picture.pictureId));
    phone.make(lineCreate(newId(), home, "Eggs"));
    await phone.shows(({ pictures }) => expect(pictures.get(picture.pictureId)).toBe("failed"));
    await laptop.shows(() => expect(laptop.words(home)).toEqual(["Milk", "Eggs"]));
    expect(phone.state.waiting.count).toBe(1);

    phone.failUploads = false;
    phone.sync.tryPictureAgain(picture.pictureId);

    await phone.sent();
    await laptop.shows(() => expect(laptop.words(home)).toHaveLength(3));
  });

  it("stays here when the household doesn't take it, and the app hears why", async () => {
    const picture = { ...files(), picture: jpeg(2400, 1800) };
    phone.makePicture(picture, lineOf(picture.pictureId));
    await phone.shows(({ pictures }) => expect(pictures.get(picture.pictureId)).toBe("failed"));
    expect(phone.refusedPictures).toEqual([
      "A picture can't be more than 1920 pixels on its longest side.",
    ]);
    expect(await phone.sync.pictureFiles(picture.pictureId)).toMatchObject(picture);
  });

  it("is sent from a browser that keeps nothing", async () => {
    const disk = { ...memoryStorage(), readPicture: async () => null };
    const app = await OpenApp.open(alex, { disk });
    await app.shows(() => expect(app.words(home)).toEqual(["Milk"]));
    const picture = files();

    app.makePicture(picture, lineOf(picture.pictureId));

    await laptop.shows(() => expect(laptop.words(home)).toEqual(["Milk", "The view"]));
  });

  it("is forgotten when its line is deleted before it was sent", async () => {
    phone.goOffline();
    const picture = files();
    const line = newId();
    phone.makePicture(picture, lineOf(picture.pictureId, line));

    phone.make(change("delete", { id: line }));

    expect(phone.state.pictures.size).toBe(0);
    expect(await phone.sync.pictureFiles(picture.pictureId)).toBeNull();
  });
});

describe("a picture deleted before it was sent", () => {
  it("is sent with its files once the deletion is undone", async () => {
    phone.goOffline();
    const [pictureId, line] = [newId(), newId()];
    const picture = { pictureId, width: 1600, height: 1200 };
    phone.makePicture(
      { pictureId, picture: jpeg(1600, 1200), thumbnail: jpeg(512, 384) },
      lineCreate(line, home, "The view", { kind: LineKind.PICTURE, picture }),
    );
    phone.make(change("delete", { id: line }));
    phone.make(change("restore", { id: line }));
    expect(phone.state.pictures.get(pictureId)).toBe("waiting");

    phone.goOnline();

    await bothShow(home, ["Milk", "The view"]);
    expect((await request(picturePath(pictureId, "picture"), sam.token)).status).toBe(200);
  });
});

describe("a daily limit of the free plan", () => {
  it("makes changes wait on the device until limits start again", async () => {
    const evening = Date.UTC(2026, 11, 22, 21);
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"], now: evening });
    let reached = true;
    await runInDurableObject(theStore(), (_, { storage }) => {
      const { sql } = storage;
      const exec = sql.exec.bind(sql);
      vi.spyOn(sql, "exec").mockImplementation((query: string, ...values: unknown[]) => {
        if (reached && /^\s*(INSERT|UPDATE|DELETE)/.test(query)) {
          throw new Error("Exceeded allowed rows written in Durable Objects free tier.");
        }
        return exec(query, ...values);
      });
    });

    phone.make(lineCreate(newId(), home, "Eggs"));
    await phone.shows(({ connection }) => expect(connection).toBe("limited"));
    phone.make(lineCreate(newId(), home, "Bread"));
    expect(phone.words(home)).toEqual(["Milk", "Eggs", "Bread"]);
    expect(phone.state.waiting.count).toBe(2);

    vi.advanceTimersByTime(3 * 60 * minute - 1);
    expect(phone.state.connection).toBe("limited");
    reached = false;
    await passTime(minute + 1);

    await phone.sent();
    expect(phone.refused).toEqual([]);
    await laptop.shows(() => expect(laptop.words(home)).toEqual(["Milk", "Eggs", "Bread"]));
  });
});

describe("the end of a session", () => {
  const signOut = ({ token }: SignedIn) =>
    request("/foyer.session.v1.SessionService/SignOut", token, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });

  it("closes its connections, and leaves other sessions'", async () => {
    expect((await signOut(alex)).status).toBe(200);

    await phone.shows(({ connection }) => expect(connection).toBe("ended"));
    expect(phone.ended).toBe(true);
    expect(laptop.state.connection).toBe("open");
  });

  it("stops a device whose browser someone else signed in on, sending nothing as them", async () => {
    const disk = memoryStorage();
    const before = await OpenApp.open(alex, { disk });
    await before.shows(() => expect(before.words(home)).toEqual(["Milk"]));
    before.goOffline();
    before.make(lineCreate(newId(), home, "Eggs"));
    await before.close();

    const after = await OpenApp.open({ ...alex, token: sam.token }, { disk });

    await after.shows(({ connection }) => expect(connection).toBe("ended"));
    expect(after.state.waiting.count).toBe(1);
    expect(laptop.words(home)).toEqual(["Milk"]);
  });

  it("doesn't come with a mistake in the allowlist, which only keeps devices offline", async () => {
    vi.spyOn(console, "error").mockReturnValue();
    const disk = memoryStorage();
    const before = await OpenApp.open(alex, { disk });
    await before.shows(() => expect(before.words(home)).toEqual(["Milk"]));
    await before.close();

    const after = await whileMembersAre("member@example.com", async () => {
      const app = await OpenApp.open(alex, { disk });
      await app.shows(({ connection }) => expect(connection).toBe("lost"));
      app.make(lineCreate(newId(), home, "Eggs"));
      return app;
    });
    expect([after.ended, after.words(home)]).toEqual([false, ["Milk", "Eggs"]]);
    after.goOnline();

    await laptop.shows(() => expect(laptop.words(home)).toEqual(["Milk", "Eggs"]));
  });
});

describe("an app out of sight", () => {
  it("lets its connection rest after a minute, and catches up once it's back", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"], now: Date.now() });
    phone.sync.setInSight(false);
    vi.advanceTimersByTime(minute);
    expect(phone.state.connection).toBe("opening");
    laptop.make(lineCreate(newId(), home, "Eggs"));
    await laptop.sent();
    expect(phone.words(home)).toEqual(["Milk"]);

    phone.sync.setInSight(true);

    await phone.shows(() => expect(phone.words(home)).toEqual(["Milk", "Eggs"]));
  });
});
