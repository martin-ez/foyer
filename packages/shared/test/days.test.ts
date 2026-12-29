import { create } from "@bufbuild/protobuf";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import {
  type ChangedDate,
  type Clock,
  comingUp,
  type DatedHousehold,
  type DatedItem,
  datesBetween,
  holdsOn,
  minutesOf,
  onToday,
  type WhenValue,
} from "@foyer/shared";
import { BudgetItemSchema } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import {
  HabitSchema,
  type Item,
  ItemSchema,
  RepeatFrom,
  type Tick,
  TickSchema,
} from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { beforeEach, describe, expect, it } from "vitest";

const clock: Clock = { today: "2026-12-22", timeZone: "Europe/Madrid" };
const at = (starts: string, ends = "", timeZone = ""): WhenValue => ({ starts, ends, timeZone });
const weekly = { repeat: "FREQ=WEEKLY;BYDAY=TU", repeatFrom: RepeatFrom.SCHEDULE };
const daily = { repeat: "FREQ=DAILY", repeatFrom: RepeatFrom.SCHEDULE };

const ofBudget = { spaceId: "budget", budget: create(BudgetItemSchema) };
const ofHabits = {
  spaceId: "habits",
  task: false,
  habit: create(HabitSchema, { colour: "sage" }),
};

type Values = Partial<
  Pick<Item, "task" | "position" | "repeat" | "repeatFrom" | "spaceId" | "budget" | "habit">
> & {
  parentId?: string;
};

/** Items by their titles, in the spaces Home, Garden and Old, which is archived, the Inbox and the
 *  Budget. */
class Pretend implements DatedHousehold {
  readonly #items = new Map<string, Item>();
  readonly #ticks: Tick[] = [];
  readonly #changed: (ChangedDate & { itemId: string })[] = [];

  constructor() {
    const space = (id: string, kind = SpaceKind.ORDINARY, archived = false) =>
      this.#items.set(id, create(ItemSchema, { id, spaceId: id, space: { kind, archived } }));
    space("inbox", SpaceKind.INBOX);
    space("budget", SpaceKind.BUDGET);
    space("habits", SpaceKind.HABITS);
    space("home");
    space("garden");
    space("old", SpaceKind.ORDINARY, true);
  }

  get items(): Iterable<Item> {
    return this.#items.values();
  }

  get spaces(): Item[] {
    return ["garden", "home"].flatMap((id) => this.item(id) ?? []);
  }

  item(id: string): Item | undefined {
    return this.#items.get(id);
  }

  historyOf(itemId: string) {
    return {
      changed: this.#changed.filter((date) => date.itemId === itemId),
      ticked: this.ticksOf(itemId).map(({ occurrence }) => occurrence),
    };
  }

  ticksOf(itemId: string): Tick[] {
    return this.#ticks.filter((tick) => tick.itemId === itemId);
  }

  occurrenceOf({ parentId }: Item): string {
    const parent = this.item(parentId);
    return parent?.repeat ? (parent.when?.starts ?? "") : "";
  }

  /** Adds a task in Home, unless `values` say otherwise. */
  add(title: string, when: WhenValue | null, values: Values = {}) {
    const { spaceId = "home" } = values;
    const place = { spaceId, parentId: spaceId, position: "A" };
    const item = { id: title, title, task: true, ...place, ...values };
    this.#items.set(title, create(ItemSchema, when ? { ...item, when } : item));
  }

  tick(itemId: string, occurrence = "", doneAt = "2026-12-22T10:00+01:00") {
    const values = { itemId, occurrence, doneAt: timestampFromDate(new Date(doneAt)) };
    this.#ticks.push(create(TickSchema, values));
  }

  change(itemId: string, occurrence: string, when: WhenValue) {
    this.#changed.push({ itemId, occurrence, when, skipped: false });
  }
}

let household: Pretend;
beforeEach(() => {
  household = new Pretend();
});

const titles = (dates: DatedItem[]) => dates.map(({ item }) => item.title);

describe("what's on Today", () => {
  const today = () => titles(onToday(household, clock));

  it("is late tasks from the oldest, what has a time, tasks by space, and what isn't one", () => {
    household.add("Inbox task", at("2026-12-22"), { spaceId: "inbox" });
    household.add("Birthday", at("2026-12-22"), { task: false, spaceId: "garden" });
    household.add("Bill", at("2026-12-22"), ofBudget);
    household.add("Home task", at("2026-12-22"));
    household.add("Garden task", at("2026-12-22"), { spaceId: "garden" });
    household.add("Dentist", at("2026-12-22T16:00", "2026-12-22T17:00"), { task: false });
    household.add("Bakery", at("2026-12-22T09:00", "2026-12-22T10:00"));
    household.add("Late", at("2026-12-20"));
    household.add("Later still", at("2026-12-18"));
    household.add("Tomorrow", at("2026-12-23"));
    household.add("Some day", null);

    expect(today()).toEqual([
      "Later still",
      "Late",
      "Bakery",
      "Dentist",
      "Garden task",
      "Home task",
      "Bill",
      "Inbox task",
      "Birthday",
    ]);
  });

  it("has something of several days on each, and isn't late until its last is over", () => {
    household.add("Visit", at("2026-12-21T09:00", "2026-12-22T11:00"), { task: false });
    household.add("Paint", at("2026-12-20", "2026-12-22"));
    household.add("Sand", at("2026-12-19", "2026-12-21"));
    household.add("Party", at("2026-12-20", "2026-12-21"), { task: false });

    expect(today()).toEqual(["Sand", "Paint", "Visit"]);
  });

  it("keeps a task in its place the day it's ticked, and no longer", () => {
    household.add("Late", at("2026-12-20"));
    household.add("First", at("2026-12-22T08:00", "2026-12-22T09:00"));
    household.add("Second", at("2026-12-22T10:00", "2026-12-22T11:00"));
    household.add("Yesterday's", at("2026-12-20"));
    household.add("Done early", at("2026-12-22"));
    household.tick("Late");
    household.tick("First");
    household.tick("Yesterday's", "", "2026-12-21T23:59+01:00");
    household.tick("Done early", "", "2026-12-21T12:00+01:00");

    expect(today()).toEqual(["Late", "First", "Second"]);
  });

  it("doesn't bring in a task of a later day that's ticked today", () => {
    household.add("Tomorrow", at("2026-12-23"));
    household.tick("Tomorrow");

    expect(today()).toEqual([]);
  });

  it("has a repeating task once, on the date it's late from", () => {
    household.add("Water", at("2026-12-19"), daily);

    expect(onToday(household, clock)).toMatchObject([{ occurrence: "2026-12-19", tick: null }]);
  });

  it("keeps a repeating task that was ticked today, which has moved on", () => {
    household.add("Water", at("2026-12-23"), daily);
    household.tick("Water", "2026-12-22");
    household.add("Bins", at("2026-12-29"), weekly);
    household.tick("Bins", "2026-12-15");
    household.tick("Bins", "2026-12-08", "2026-12-08T10:00+01:00");

    const found = onToday(household, clock);
    expect(titles(found)).toEqual(["Bins", "Water"]);
    expect(found).toMatchObject([
      { occurrence: "2026-12-15", tick: { itemId: "Bins" } },
      { occurrence: "2026-12-22", tick: { itemId: "Water" } },
    ]);
  });

  it("leaves out archived spaces, and what the Budget pays on its own", () => {
    household.add("Archived", at("2026-12-22"), { spaceId: "old" });
    household.add("Rent", at("2026-12-22"), { ...ofBudget, task: false });

    expect(today()).toEqual([]);
  });

  it("has a habit among the tasks, ticked for today, until the day ends", () => {
    household.add("Read", at("2026-12-22"), { ...ofHabits, ...daily });
    household.add("Birthday", at("2026-12-22"), { task: false });
    household.add("Home task", at("2026-12-22"));
    household.tick("Read", "2026-12-22");

    const found = onToday(household, clock);
    expect(titles(found)).toEqual(["Home task", "Read", "Birthday"]);
    expect(found[1]).toMatchObject({ ticksFor: "2026-12-22", tick: { itemId: "Read" } });
  });

  it("never has a late habit, nor one that was deleted", () => {
    household.add("Read", at("2026-12-21"), ofHabits);
    household.add("Run", at("2026-12-15"), { ...ofHabits, ...weekly });
    const endedAt = timestampFromDate(new Date("2026-12-20"));
    const ended = create(HabitSchema, { colour: "teal", endedAt });
    household.add("Shower", at("2026-12-22"), { ...ofHabits, habit: ended });

    expect(onToday(household, clock)).toMatchObject([{ first: "2026-12-22", tick: null }]);
  });

  it("ticks a habit moved to another day for the day it's on", () => {
    household.add("Run", at("2026-12-15"), { ...ofHabits, ...weekly });
    household.change("Run", "2026-12-15", at("2026-12-16"));
    household.tick("Run", "2026-12-16");

    const dates = datesBetween(household, clock, "2026-12-14", "2026-12-29");
    expect(dates.map(({ ticksFor, tick }) => [ticksFor, tick !== null])).toEqual([
      ["2026-12-16", true],
      ["2026-12-22", false],
      ["2026-12-29", false],
    ]);
    expect(dates.map(({ isToCome, place }) => [isToCome, place])).toEqual([
      [false, "task"],
      [false, "task"],
      [true, "task"],
    ]);
  });

  it("ticks a task in one that repeats for the date that one is on", () => {
    household.add("Weekly shop", at("2026-12-29"), weekly);
    household.add("Milk", at("2026-12-22"), { parentId: "Weekly shop" });

    expect(onToday(household, clock)).toMatchObject([{ occurrence: "", ticksFor: "2026-12-29" }]);
  });
});

describe("what's on the days of a calendar", () => {
  const between = (from: string, to: string) => datesBetween(household, clock, from, to);

  it("has each thing where it goes: at an hour, across days, by its name, or among the tasks", () => {
    household.add("Dinner", at("2026-12-22T21:00", "2026-12-23T01:00"), { task: false });
    household.add("Call", at("2026-12-22T09:00", "2026-12-22T09:30"));
    household.add("Trip", at("2026-12-20", "2026-12-24"), { task: false });
    household.add("Birthday", at("2026-12-22"), { task: false });
    household.add("Home task", at("2026-12-22"));
    household.add("Garden task", at("2026-12-22"), { spaceId: "garden" });
    const dates = between("2026-12-21", "2026-12-27");

    const { hours, names, tasks } = holdsOn(dates, "2026-12-22");
    expect(titles(hours)).toEqual(["Call", "Dinner"]);
    expect(titles(names)).toEqual(["Birthday", "Trip"]);
    expect(titles(tasks)).toEqual(["Garden task", "Home task"]);
    const after = holdsOn(dates, "2026-12-23");
    expect([after.hours, titles(after.names), after.tasks]).toEqual([[], ["Trip"], []]);
  });

  it("has what repeats on each of its dates, and says which are still to come", () => {
    household.add("Swimming", at("2026-12-15"), { task: false, ...weekly });

    const dates = between("2026-12-15", "2027-01-03");
    expect(dates.map(({ first, isToCome }) => [first, isToCome])).toEqual([
      ["2026-12-15", false],
      ["2026-12-22", false],
      ["2026-12-29", true],
    ]);
  });

  it("keeps the dates a repeating task was ticked for, where they were moved to", () => {
    household.add("Bins", at("2026-12-22"), weekly);
    household.tick("Bins", "2026-12-08", "2026-12-08T10:00+01:00");
    household.change("Bins", "2026-12-15", at("2026-12-16"));
    household.tick("Bins", "2026-12-15", "2026-12-16T10:00+01:00");

    const dates = between("2026-12-07", "2026-12-22");
    expect(dates.map(({ first, tick }) => [first, tick !== null])).toEqual([
      ["2026-12-08", true],
      ["2026-12-16", true],
      ["2026-12-22", false],
    ]);
  });

  it("shows a time fixed in another time zone as the clock has it", () => {
    const late = at("2026-12-22T20:00", "2026-12-22T21:00", "America/New_York");
    household.add("Call home", late, { task: false });

    expect(between("2026-12-22", "2026-12-23")).toMatchObject([
      { first: "2026-12-23", shown: { starts: "2026-12-23T02:00" }, place: "hour" },
    ]);
  });
});

describe("what's coming up in a space", () => {
  const event = { task: false };
  const next = (time = "10:00", spaceId = "home") =>
    comingUp(household, { ...clock, minute: minutesOf(time) }, spaceId)?.item.title ?? null;

  it("is the next thing there, a task or not, wherever in the space it is", () => {
    household.add("Walk", at("2026-12-26T11:00", "2026-12-26T12:00"), event);
    expect(next()).toBe("Walk");

    household.add("Trip", null, event);
    household.add("Pack", at("2026-12-25"), { parentId: "Trip" });
    expect(next()).toBe("Pack");

    household.add("Planting", at("2026-12-24"), { ...event, spaceId: "garden" });
    expect(next()).toBe("Pack");
    expect(next("10:00", "garden")).toBe("Planting");
  });

  it("is only something at most a week away", () => {
    household.add("Concert", at("2026-12-30"), event);
    expect(next()).toBeNull();

    household.add("Dentist", at("2026-12-29T18:00"), event);
    expect(next()).toBe("Dentist");
  });

  it("has a time until it starts, and is before what's only on that day, tasks first", () => {
    household.add("Birthday", at("2026-12-22"), event);
    household.add("Bins", at("2026-12-22"));
    household.add("Swimming", at("2026-12-22T17:00", "2026-12-22T18:00"), event);

    expect(next("16:59")).toBe("Swimming");
    expect(next("17:00")).toBe("Bins");
    household.tick("Bins");
    expect(next("23:59")).toBe("Birthday");
  });

  it("isn't something that started on an earlier day, nor a late task", () => {
    household.add("Visit", at("2026-12-21", "2026-12-24"), event);
    household.add("Late", at("2026-12-20"));
    household.add("Bins", at("2026-12-15"), weekly);

    expect(next()).toBeNull();
  });

  it("is the next date of something that repeats, or for a task, the one it's on now", () => {
    household.add("Swimming", at("2026-12-01T17:00", "2026-12-01T18:00"), { ...event, ...weekly });
    const swimming = (time: string) =>
      comingUp(household, { ...clock, minute: minutesOf(time) }, "home");
    expect(swimming("16:00")).toMatchObject({ first: "2026-12-22", occurrence: "2026-12-22" });
    expect(swimming("17:30")).toMatchObject({ first: "2026-12-29", occurrence: "2026-12-29" });

    household.add("Plants", at("2026-12-23"), daily);
    expect(swimming("17:30")).toMatchObject({ first: "2026-12-23", ticksFor: "2026-12-23" });
    household.change("Plants", "2026-12-23", at("2026-12-28"));
    expect(swimming("17:30")).toMatchObject({ first: "2026-12-28", occurrence: "2026-12-23" });
  });

  it("is only of spaces people made that aren't archived", () => {
    for (const spaceId of ["inbox", "old", "habits"]) {
      household.add(`In ${spaceId}`, at("2026-12-23"), { ...event, spaceId });
      expect(next("10:00", spaceId)).toBeNull();
    }
  });
});
