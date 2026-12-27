import { change, datesBetween, newId, onToday } from "@foyer/shared";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messages } from "../src/frame/messages";
import type { Step } from "../src/frame/trail";
import { clock } from "../src/household/clock";
import { skipFromPage } from "../src/household/deleting";
import { followPages } from "../src/household/follow-pages";
import { placeOf } from "../src/household/item-facts";
import { dateOpened } from "../src/household/skipping";
import { Holding } from "../src/moving/holding";
import { Paper } from "../src/writing/paper";
import { PretendDevice, today } from "./pretend-device";

const [lastTuesday, thursday, friday, nextTuesday] = [
  "2026-12-15",
  "2026-12-24",
  "2026-12-25",
  "2026-12-29",
];

let device: PretendDevice;
let holding: Holding;
let list: Paper;
let stop: () => void;

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 22, 9) });
  device = await new PretendDevice("/").open();
  holding = new Holding(device.editor, device.household);
  list = new Paper("today", "today", { day: today });
  stop = followPages(device.household, device.places, device.opened);
});
afterEach(async () => {
  stop();
  holding.stop();
  messages.drop();
  await device.close();
  vi.useRealTimers();
});

type Values = {
  when?: ReturnType<typeof on>;
  repeat?: string;
  repeatFrom?: RepeatFrom;
  task?: boolean;
  parentId?: string;
  position?: string;
  habit?: { colour: string };
};

const on = (starts: string, ends = "") => ({ starts, ends, timeZone: "" });
const weekly = { repeat: "FREQ=WEEKLY;BYDAY=TU", repeatFrom: RepeatFrom.SCHEDULE };
const daily = { repeat: "FREQ=DAILY", repeatFrom: RepeatFrom.SCHEDULE };

function add(title: string, values: Values = {}) {
  const itemId = newId();
  const position = `a${device.view.rowsIn(device.home).length}`;
  const place = { parentId: device.home, position };
  const value = { itemId, ...place, title, task: true, when: on(today), ...values };
  device.make(change({ case: "itemCreate", value }));
  return itemId;
}

function deleteChosen(paper: Paper, ...ids: string[]) {
  const [first = "", ...others] = ids;
  holding.choose(paper, first);
  for (const id of others) holding.toggle(id);
  holding.delete();
}

const said = () => messages.shown.get()?.words;
const offers = () => messages.shown.get()?.offers.map(({ title }) => title);
const take = (title: string) =>
  messages.take(messages.shown.get()?.offers.find((offer) => offer.title === title));
const listed = () => onToday(device.view, clock.get()).map(({ item }) => item.title);
const daysOf = (id: string, from = lastTuesday, to = "2027-01-05") =>
  datesBetween(device.view, clock.get(), from, to)
    .filter(({ item }) => item.id === id)
    .map(({ first }) => first);

describe("deleting a line chosen on Today that repeats", () => {
  it("takes away only today's date, and Undo puts it back", () => {
    const swimming = add("Leo’s swimming", { ...weekly, task: false });

    deleteChosen(list, swimming);

    expect(daysOf(swimming)).toEqual([nextTuesday, "2027-01-05"]);
    expect(said()).toBe("“Leo’s swimming” is off today, just this once");
    expect(offers()).toEqual(["Delete them all", "Undo"]);
    expect(holding.chosen.get()).toBeNull();
    take("Undo");
    expect(daysOf(swimming)).toEqual([today, nextTuesday, "2027-01-05"]);
  });

  it("can go on to delete them all, which Undo brings back with that date", () => {
    const swimming = add("Leo’s swimming", weekly);
    deleteChosen(list, swimming);

    take("Delete them all");

    expect(device.found(swimming)).toBeUndefined();
    expect(said()).toBe("“Leo’s swimming” is deleted");
    expect(offers()).toEqual(["Undo"]);
    take("Undo");
    expect(daysOf(swimming)).toEqual([today, nextTuesday, "2027-01-05"]);
  });

  it("is taken back with the last thing someone did too, and so is its message", () => {
    const swimming = add("Leo’s swimming", weekly);
    deleteChosen(list, swimming);

    device.editor.takeBack();

    expect(daysOf(swimming)).toEqual([today, nextTuesday, "2027-01-05"]);
    expect(said()).toBeUndefined();
  });

  it("moves a late task on to its next date", () => {
    const bins = add("Bins out", { ...weekly, when: on(lastTuesday) });
    expect(listed()).toEqual(["Bins out"]);

    deleteChosen(list, bins);

    expect(said()).toBe("“Bins out” is off Tue 15 Dec, just this once");
    expect(daysOf(bins)).toEqual([today, nextTuesday, "2027-01-05"]);
  });

  it("takes a task done today off the list, and Undo brings it back done", () => {
    const plants = add("Water the plants", daily);
    device.editor.tick(plants, today, true);
    expect(listed()).toEqual(["Water the plants"]);

    deleteChosen(list, plants);

    expect(listed()).toEqual([]);
    expect(daysOf(plants, today, thursday)).toEqual(["2026-12-23", thursday]);
    take("Undo");
    expect(listed()).toEqual(["Water the plants"]);
    expect(device.view.ticksOf(plants)).toMatchObject([{ occurrence: today }]);
  });
});

describe("deleting a habit chosen on Today", () => {
  it("takes away only today's date, and keeps the days it was done once they're all deleted", () => {
    const place = { parentId: device.habits, position: "a0" };
    const read = add("Read", { ...daily, ...place, task: false, habit: { colour: "moss" } });
    device.editor.tick(read, today, true);

    deleteChosen(list, read);

    expect(said()).toBe("“Read” is off today, just this once");
    expect(listed()).toEqual([]);
    expect(device.view.ticksOf(read)).toMatchObject([{ occurrence: today }]);
    take("Delete them all");
    expect(said()).toBe("“Read” is deleted. Its days stay in the quilt");
    expect(device.found(read)?.habit?.endedAt).toBeDefined();
    expect(daysOf(read)).toEqual([]);
    expect(device.view.ticksOf(read)).toMatchObject([{ occurrence: today }]);
    take("Undo");
    expect(listed()).toEqual(["Read"]);
  });
});

describe("deleting a line chosen on another day that repeats", () => {
  const day = new Paper(thursday, thursday, { day: thursday });

  it("takes away only that day's date", () => {
    const plants = add("Water the plants", daily);

    deleteChosen(day, plants);

    expect(daysOf(plants, today, friday)).toEqual([today, "2026-12-23", friday]);
    expect(said()).toBe("“Water the plants” is off Thu 24 Dec, just this once");
  });

  it("takes away the date that was moved there, and Undo puts it back there", () => {
    const swimming = add("Leo’s swimming", weekly);
    const moved = { itemId: swimming, occurrence: today, when: on(thursday) };
    device.make(change({ case: "occurrenceSet", value: moved }));

    deleteChosen(day, swimming);

    expect(daysOf(swimming)).toEqual([nextTuesday, "2027-01-05"]);
    expect(said()).toBe("“Leo’s swimming” is off Thu 24 Dec, just this once");
    take("Undo");
    expect(daysOf(swimming)).toEqual([thursday, nextTuesday, "2027-01-05"]);
  });

  it("says every day of one that lasts several", () => {
    const yearly = { repeat: "FREQ=YEARLY", repeatFrom: RepeatFrom.SCHEDULE };
    const fair = add("The fair", { ...yearly, when: on("2026-12-24", "2026-12-27"), task: false });

    deleteChosen(day, fair);

    expect(said()).toBe("“The fair” is off Thu 24 to Sun 27 Dec, just this once");
  });
});

describe("deleting lines that have no single date to lose", () => {
  it("deletes what doesn't repeat, and a task that repeats from the day it's ticked", () => {
    const rake = add("Rake");
    const filter = add("Change the filter", { ...daily, repeatFrom: RepeatFrom.TICK });

    deleteChosen(list, rake);
    expect(said()).toBe("“Rake” is deleted");
    deleteChosen(list, filter);
    expect(said()).toBe("“Change the filter” is deleted");

    expect([rake, filter].map((id) => device.found(id))).toEqual([undefined, undefined]);
  });

  it("deletes a bill with all its dates", () => {
    const itemId = newId();
    const monthly = { repeat: "FREQ=MONTHLY;BYMONTHDAY=22", repeatFrom: RepeatFrom.SCHEDULE };
    const budget = { kind: BudgetKind.EXPENSE, amount: 60_00n };
    const place = { parentId: device.budget, position: "a0" };
    const value = { itemId, ...place, title: "Water", task: true, when: on(today), budget };
    device.make(change({ case: "itemCreate", value: { ...value, ...monthly } }));

    device.editor.moves.delete([itemId], { from: list });

    expect(device.found(itemId)).toBeUndefined();
    expect(said()).toBe("“Water” is deleted");
  });

  it("deletes all the dates on the page something is written in", () => {
    const swimming = add("Leo’s swimming", weekly);

    deleteChosen(new Paper(device.home, device.home), swimming);

    expect(device.found(swimming)).toBeUndefined();
    expect(said()).toBe("“Leo’s swimming” is deleted");
  });
});

describe("deleting several lines chosen on Today", () => {
  it("says how many only lose that date, and one Undo brings back all of them", () => {
    const rake = add("Rake");
    const swimming = add("Leo’s swimming", weekly);
    const plants = add("Water the plants", daily);

    deleteChosen(list, rake, swimming, plants);

    expect(device.found(rake)).toBeUndefined();
    expect(listed()).toEqual([]);
    expect([swimming, plants].map((id) => daysOf(id)[0])).toEqual([nextTuesday, "2026-12-23"]);
    expect(said()).toBe("3 lines deleted, 2 of them just this once");
    expect(offers()).toEqual(["Undo"]);
    take("Undo");
    expect(listed()).toEqual(["Rake", "Leo’s swimming", "Water the plants"]);
  });

  it("says so once when all of them only lose that date", () => {
    deleteChosen(list, add("Leo’s swimming", weekly), add("Water the plants", daily));

    expect(said()).toBe("2 lines deleted, just this once");
  });
});

describe("the date a page was opened from", () => {
  const opened = (id: string, step: Partial<Step>) =>
    dateOpened(device.view, [
      { id: "calendar", way: "place" },
      { id, way: "listed", ...step },
    ]);

  it("is the one of the row or the block it was opened from, where it moved to", () => {
    const swimming = add("Leo’s swimming", weekly);
    const row = placeOf(swimming, nextTuesday);
    expect(opened(swimming, { row })).toMatchObject({ occurrence: nextTuesday });

    const moved = { itemId: swimming, occurrence: nextTuesday, when: on(friday) };
    device.make(change({ case: "occurrenceSet", value: moved }));

    expect(opened(swimming, { row })?.when.starts).toBe(friday);
  });

  it("is none for a page opened from its document or by a link, or without other dates", () => {
    const swimming = add("Leo’s swimming", weekly);
    const row = placeOf(swimming, today);
    expect(opened(swimming, { way: "row", row })).toBeNull();
    expect(opened(swimming, { way: "link" })).toBeNull();
    expect(opened(swimming, {})).toBeNull();

    const rake = add("Rake");
    expect(opened(rake, { row: rake })).toBeNull();
    const filter = add("Change the filter", { ...daily, repeatFrom: RepeatFrom.TICK });
    expect(opened(filter, { row: placeOf(filter, today) })).toBeNull();
  });

  it("is none once it's skipped or ticked", () => {
    const [swimming, plants] = [add("Leo’s swimming", weekly), add("Water the plants", daily)];
    const value = { itemId: swimming, occurrence: today, skipped: true };
    device.make(change({ case: "occurrenceSet", value }));
    device.editor.tick(plants, today, true);

    expect(opened(swimming, { row: placeOf(swimming, today) })).toBeNull();
    expect(opened(plants, { row: placeOf(plants, today) })).toBeNull();
  });

  it("is known when it's opened from the row someone types in", () => {
    const plants = add("Water the plants", daily);
    const day = new Paper(thursday, thursday, { day: thursday });
    device.places.open(thursday, "row");
    device.tap(day, plants);

    device.editor.open(device.editor.on.get(), placeOf(plants, thursday));

    const { trail } = device.places.place.get();
    expect(dateOpened(device.view, trail)).toMatchObject({ id: plants, occurrence: thursday });
  });
});

describe("skipping a date from the page that was opened from it", () => {
  const openPages = () => device.places.place.get().trail.map(({ id }) => id);

  function skipFrom(day: string, id: string) {
    device.places.goTo([{ id: "calendar", way: "place" }]);
    device.places.open(day, "row");
    device.places.open(id, "listed", placeOf(id, day));
    const date = dateOpened(device.view, device.places.place.get().trail);
    if (date) skipFromPage(device.editor, device.household, device.places, date);
  }

  it("goes back to the day, and Undo opens the page again", () => {
    const swimming = add("Leo’s swimming", weekly);

    skipFrom(nextTuesday, swimming);

    expect(openPages()).toEqual(["calendar", nextTuesday]);
    expect(daysOf(swimming)).toEqual([today, "2027-01-05"]);
    expect(said()).toBe("“Leo’s swimming” is off Tue 29 Dec, just this once");
    take("Undo");
    expect(openPages()).toEqual(["calendar", nextTuesday, swimming]);
    expect(daysOf(swimming)).toEqual([today, nextTuesday, "2027-01-05"]);
    expect(dateOpened(device.view, device.places.place.get().trail)).not.toBeNull();
  });

  it("can go on to delete them all, and Undo opens the page again", () => {
    const swimming = add("Leo’s swimming", weekly);
    skipFrom(nextTuesday, swimming);

    take("Delete them all");
    expect(device.found(swimming)).toBeUndefined();
    expect(openPages()).toEqual(["calendar", nextTuesday]);
    take("Undo");

    expect(openPages()).toEqual(["calendar", nextTuesday, swimming]);
    expect(daysOf(swimming)).toEqual([today, nextTuesday, "2027-01-05"]);
  });
});
