import { reset } from "cloudflare:test";
import {
  changeLaterOnes,
  currentOccurrence,
  moveAll,
  newId,
  ownItem,
  skipDate,
} from "@foyer/shared";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { change, checkDevices, type Device, itemCreate, join, makeSpace } from "./device";

const noThing = "There's no such item or line.";
const notOn = "It doesn't repeat on that day.";
const minute = 60 * 1000;
const day = "2026-12-29";
const weekly = {
  title: "Class",
  when: { starts: "2026-12-22T18:00", ends: "2026-12-22T19:00", timeZone: "" },
  repeat: "FREQ=WEEKLY;BYDAY=TU",
  repeatFrom: RepeatFrom.SCHEDULE,
};

let alex: Device;
let sam: Device;
let home: string;
let series: string;

beforeEach(async () => {
  alex = await join("Alex");
  sam = await join("Sam");
  home = await makeSpace(alex, "Home");
  await makeSpace(alex, "Personal", false);
  series = newId();
  expect(await alex.make(itemCreate(series, home, weekly))).toEqual([null]);
  await syncBoth();
});

afterEach(async () => {
  await checkDevices();
  await reset();
});

const syncBoth = () => Promise.all([alex.sync(), sam.sync()]);
const skip = (itemId = series, occurrence = day) =>
  change("occurrenceSet", { itemId, occurrence, skipped: true });
const moveTo = (starts: string, itemId = series, occurrence = day) =>
  change("occurrenceSet", { itemId, occurrence, when: { starts } });
const putBack = (itemId = series, occurrence = day) =>
  change("occurrenceSet", { itemId, occurrence });
const own = (itemId: string, values: Parameters<typeof itemCreate>[2] = {}) =>
  itemCreate(itemId, home, {
    title: "Class outdoors",
    when: { starts: day },
    seriesId: series,
    occurrence: day,
    ...values,
  });
const dates = (device: Device) =>
  [...device.occurrences.values()].map(({ itemId, occurrence, when, skipped }) => ({
    itemId,
    occurrence,
    starts: when?.starts ?? "",
    skipped,
  }));

describe("changing one date of something that repeats", () => {
  it("moves, skips and puts it back for everyone who sees it, and leaves the others", async () => {
    const before = alex.items.get(series);

    expect(await sam.make(moveTo("2026-12-30T17:00"))).toEqual([null]);
    await syncBoth();
    expect(dates(alex)).toEqual([
      { itemId: series, occurrence: day, starts: "2026-12-30T17:00", skipped: false },
    ]);

    expect(await alex.make(skip())).toEqual([null]);
    await syncBoth();
    expect(dates(sam)).toEqual([{ itemId: series, occurrence: day, starts: "", skipped: true }]);

    expect(await sam.make(putBack())).toEqual([null]);
    await syncBoth();
    expect(dates(alex)).toEqual([{ itemId: series, occurrence: day, starts: "", skipped: false }]);
    expect(alex.items.get(series)).toEqual(before);
  });

  it("keeps the change to each date made last, whenever it arrives", async () => {
    const now = Date.now();

    await alex.makeAt(now - minute, skip());
    await sam.makeAt(now - 2 * minute, moveTo("2026-12-30"));
    await sam.makeAt(now - 2 * minute, moveTo("2027-01-06", series, "2027-01-05"));

    await syncBoth();
    expect(dates(sam)).toEqual([
      { itemId: series, occurrence: day, starts: "", skipped: true },
      { itemId: series, occurrence: "2027-01-05", starts: "2027-01-06", skipped: false },
    ]);
  });

  it("goes where the item goes, and only to those who see it", async () => {
    await alex.make(skip());
    await syncBoth();
    expect(sam.occurrences.size).toBe(1);

    const personal = alex.space("Personal");
    await alex.make(change("move", { id: series, parentId: personal, position: "" }));
    await syncBoth();
    expect(alex.occurrences.size).toBe(1);
    expect(sam.occurrences.size).toBe(0);
    expect(await sam.make(skip())).toEqual([noThing]);

    await alex.make(change("spaceSetShared", { spaceId: personal, shared: true }));
    await syncBoth();
    expect(dates(sam)).toEqual([{ itemId: series, occurrence: day, starts: "", skipped: true }]);
  });

  it("goes with a deleted item, and comes back with it", async () => {
    await alex.make(skip(), change("delete", { id: series }));
    await syncBoth();
    expect(sam.occurrences.size).toBe(0);

    await alex.make(change("restore", { id: series }));
    await syncBoth();
    expect(dates(sam)).toEqual([{ itemId: series, occurrence: day, starts: "", skipped: true }]);
  });

  it("is forgotten once the item turns back into text, even if it's an item again", async () => {
    const { when, repeat, repeatFrom } = weekly;
    expect(
      await alex.make(
        skip(),
        change("itemSetRepeat", { itemId: series }),
        change("itemSetWhen", { itemId: series }),
        change("itemTurnIntoText", { itemId: series }),
      ),
    ).toEqual(Array(4).fill(null));
    await syncBoth();
    expect(sam.lines.has(series)).toBe(true);

    await alex.make(
      change("itemSetWhen", { itemId: series, when }),
      change("itemSetRepeat", { itemId: series, repeat, repeatFrom }),
    );

    await syncBoth();
    expect(sam.items.get(series)).toMatchObject({ when, repeat });
    expect(sam.occurrences.size).toBe(0);
  });

  it("refuses a day it isn't on, and what isn't a date", async () => {
    const [once, budget] = [newId(), alex.space(SpaceKind.BUDGET)];
    const rent = newId();
    const monthly = { repeat: "FREQ=MONTHLY;BYMONTHDAY=1", repeatFrom: RepeatFrom.SCHEDULE };
    const expense = { kind: BudgetKind.EXPENSE, amountCents: 90000n, currency: "EUR" };
    expect(
      await alex.make(
        itemCreate(once, home, { when: { starts: day } }),
        itemCreate(rent, budget, { when: { starts: "2027-01-01" }, ...monthly, budget: expense }),
      ),
    ).toEqual([null, null]);

    expect(
      await alex.make(
        skip(series, "2026-12-28"),
        skip(once),
        skip(series, "Tuesday"),
        change("occurrenceSet", {
          itemId: series,
          occurrence: day,
          when: { starts: day },
          skipped: true,
        }),
        moveTo("tomorrow"),
        skip(rent, "2027-01-01"),
        skip(newId()),
      ),
    ).toEqual([
      notOn,
      notOn,
      "An occurrence is a day, as in “2026-12-22”.",
      "One date is moved or skipped, not both.",
      "A date is a day, as in “2026-12-22”, or a day and a time, as in “2026-12-22T19:00”.",
      "A budget item's dates can't change one at a time.",
      noThing,
    ]);
    await alex.sync();
    expect(alex.occurrences.size).toBe(0);
  });
});

describe("making one date an item of its own", () => {
  it("skips that date in what it's from, and says which it is", async () => {
    const id = newId();

    expect(await sam.make(own(id))).toEqual([null]);

    await syncBoth();
    expect(alex.items.get(id)).toMatchObject({
      title: "Class outdoors",
      seriesId: series,
      occurrence: day,
      repeat: "",
    });
    expect(dates(alex)).toEqual([{ itemId: series, occurrence: day, starts: "", skipped: true }]);
  });

  it("keeps the item when what it's from is deleted", async () => {
    const id = newId();
    await alex.make(own(id), change("delete", { id: series }));

    await syncBoth();
    expect(sam.has(series)).toBe(false);
    expect(sam.items.get(id)).toMatchObject({ seriesId: series, occurrence: day });
  });

  it("lets that date go back to the others once the item is deleted", async () => {
    const id = newId();
    await alex.make(own(id));

    expect(await alex.make(putBack())).toEqual(["That date is an item of its own."]);
    expect(await alex.make(change("delete", { id }), putBack())).toEqual([null, null]);

    await syncBoth();
    expect(dates(sam)).toEqual([{ itemId: series, occurrence: day, starts: "", skipped: false }]);
  });

  it("refuses a date that has one, one that isn't, and one that repeats", async () => {
    const [id, gone] = [newId(), newId()];
    const { repeat, repeatFrom } = weekly;
    await alex.make(own(id), itemCreate(gone, home, weekly), change("delete", { id: gone }));

    expect(
      await alex.make(
        own(newId()),
        own(newId(), { occurrence: "2026-12-30" }),
        own(newId(), { occurrence: "2027-01-05", repeat, repeatFrom }),
        own(newId(), { seriesId: "" }),
        own(newId(), { seriesId: gone }),
        change("itemSetRepeat", { itemId: id, repeat, repeatFrom }),
      ),
    ).toEqual([
      "That date is an item of its own.",
      notOn,
      "One date of something that repeats can't repeat on its own.",
      "Only one date of something that repeats has an occurrence.",
      "What it's one date of is deleted. Bring that back first.",
      "One date of something that repeats can't repeat on its own.",
    ]);
  });
});

describe("the changes an app makes to something that repeats", () => {
  const itemIn = (device: Device, id = series) => {
    const item = device.items.get(id);
    if (!item) throw new Error("The device doesn't have the item.");
    return item;
  };
  const evening = { starts: "2027-01-06T20:00", ends: "2027-01-06T21:00", timeZone: "" };

  it("move all of its dates", async () => {
    await alex.make(moveTo("2027-01-07", series, "2027-01-05"));
    await syncBoth();

    const changes = moveAll(itemIn(sam), sam.occurrences.values(), "2027-01-05", evening);
    expect(await sam.makeTogether(...changes)).toEqual(changes.map(() => null));

    await syncBoth();
    expect(itemIn(alex)).toMatchObject({
      when: { starts: "2026-12-23T20:00", ends: "2026-12-23T21:00" },
      repeat: "FREQ=WEEKLY;BYDAY=WE",
    });
    expect(dates(alex)).toMatchObject([{ occurrence: "2027-01-05", starts: "", skipped: false }]);
  });

  it("move one and all later ones, and leave those before", async () => {
    await alex.make(skip(series, "2026-12-29"), skip(series, "2027-01-12"));
    await syncBoth();
    const later = { ...evening, starts: "2027-01-05T20:00", ends: "2027-01-05T21:00" };

    const { id, changes } = changeLaterOnes(
      itemIn(sam),
      sam.occurrences.values(),
      "2027-01-05",
      later,
      [],
    );
    expect(await sam.makeTogether(...changes)).toEqual(changes.map(() => null));

    await syncBoth();
    expect(itemIn(alex)).toMatchObject({
      when: weekly.when,
      repeat: "FREQ=WEEKLY;BYDAY=TU;UNTIL=20270104",
    });
    expect(itemIn(alex, id)).toMatchObject({ title: "Class", when: later, repeat: weekly.repeat });
    expect(dates(alex)).toContainEqual({
      itemId: id,
      occurrence: "2027-01-12",
      starts: "",
      skipped: true,
    });
  });

  it("skip a date a task was ticked for, which leaves it on the next one", async () => {
    const [chore, tickId] = [newId(), newId()];
    const value = { tickId, itemId: chore, occurrence: "2026-12-22", today: "2026-12-22" };
    await alex.make(itemCreate(chore, home, { ...weekly, task: true }), change("itemTick", value));
    await syncBoth();
    const next = { when: { starts: "2026-12-29T18:00", ends: "2026-12-29T19:00" } };
    expect(itemIn(sam, chore)).toMatchObject(next);

    const changes = skipDate({ id: chore }, "2026-12-22", { ticked: ["2026-12-22"] }, "2026-12-22");
    expect(await sam.makeTogether(...changes)).toEqual([null, null]);

    await syncBoth();
    expect(alex.ticks.size).toBe(0);
    expect(dates(alex)).toMatchObject([{ occurrence: "2026-12-22", skipped: true }]);
    const changed = alex.occurrences.values();
    expect(currentOccurrence(itemIn(alex, chore), { changed }, "2026-12-22", "")).toMatchObject({
      occurrence: "2026-12-29",
    });
  });

  it("make a moved date an item where it went", async () => {
    await alex.make(moveTo("2026-12-30T10:00"));
    await syncBoth();

    const { id, changes } = ownItem(itemIn(sam), sam.occurrences.values(), day, []);
    expect(await sam.makeTogether(...changes)).toEqual([null]);

    await syncBoth();
    expect(itemIn(alex, id)).toMatchObject({
      title: "Class",
      when: { starts: "2026-12-30T10:00" },
      seriesId: series,
    });
    expect(dates(alex)).toMatchObject([{ occurrence: day, starts: "", skipped: true }]);
  });
});
