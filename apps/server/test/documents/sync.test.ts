import { reset, runInDurableObject } from "cloudflare:test";
import { newId } from "@foyer/shared/documents";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { memoryStorage } from "../../../client/src/documents/sync/storage";
import { change, itemCreate, lineCreate, theStore } from "./device";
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

describe("writing in a line", () => {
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
    const writing = await typeAndDrop(milk, "Oat milk");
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
  it("closes its connections, and leaves other sessions'", async () => {
    const path = "/foyer.session.v1.SessionService/SignOut";
    const headers = { "Content-Type": "application/json" };

    const answer = await request(path, alex.token, { method: "POST", headers, body: "{}" });

    expect(answer.status).toBe(200);
    await phone.shows(({ connection }) => expect(connection).toBe("ended"));
    expect(phone.ended).toBe(true);
    expect(laptop.state.connection).toBe("open");
  });
});
