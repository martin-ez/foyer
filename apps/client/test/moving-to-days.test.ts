import { change, newId } from "@foyer/shared";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type DayPlace, heldOnDays } from "../src/calendar/held-on-days";
import { addRoom } from "../src/calendar/named-on-days";
import { messages } from "../src/frame/messages";
import { Holding } from "../src/moving/holding";
import { Paper } from "../src/writing/paper";
import { PretendDevice, today } from "./pretend-device";

const thursday = "2026-12-24";

let device: PretendDevice;
let holding: Holding;
let list: Paper;

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 22, 9) });
  device = await new PretendDevice("/").open();
  holding = new Holding(device.editor, device.household);
  list = new Paper("today", "today", { day: today });
});
afterEach(async () => {
  holding.stop();
  messages.drop();
  await device.close();
  vi.useRealTimers();
});

type Item = { when?: ReturnType<typeof on>; repeat?: string; task?: boolean };

const on = (starts: string, ends = "") => ({ starts, ends, timeZone: "" });

function add(title: string, values: Item = {}) {
  const itemId = newId();
  const position = `a${device.view.rowsIn(device.home).length}`;
  const value = { itemId, parentId: device.home, position, title, task: true, ...values };
  device.make(change({ case: "itemCreate", value }));
  return itemId;
}

const whenOf = (id: string) => device.found(id)?.when;
const said = () => messages.shown.get()?.words;
const spoken = () => messages.spoken.get()?.words;

function drop(id: string, place: DayPlace, from = list) {
  holding.lift(from, id);
  const goes = holding.goesOn(place);
  holding.hover(goes && { on: goes });
  holding.letGo(true);
}

describe("a row of a list held over the days", () => {
  it("shows an hour long from the half hour it's over, for as long as it's there", () => {
    const bread = add("Bake bread", { when: on(today) });
    holding.lift(list, bread);
    const place = holding.goesOn({ over: "hours", day: today, at: 620 });

    holding.hover(place && { on: place });
    expect(heldOnDays.get()).toMatchObject({ day: today, at: 630, minutes: 60 });

    holding.hover(null);
    expect(heldOnDays.get()).toBeNull();
  });

  it("can't go to the days when it can't have one, as what's said on a page", () => {
    const lineId = newId();
    const place = { parentId: device.home, position: "a0" };
    device.make(change({ case: "lineCreate", value: { lineId, ...place, text: "A note" } }));
    holding.lift(new Paper(device.home, device.home), lineId);

    expect(holding.goesOn({ over: "heading", day: thursday })).toBeNull();
  });
});

describe("a row of a list dropped on the days", () => {
  it("gets the hour it's dropped at, an hour long, and loses it again with Undo", () => {
    const bread = add("Bake bread", { when: on(today) });

    drop(bread, { over: "hours", day: today, at: 620 });

    expect(whenOf(bread)).toMatchObject(on(`${today}T10:30`, `${today}T11:30`));
    expect(said()).toBeUndefined();
    expect(spoken()).toBe("“Bake bread” is today, 10:30");
    device.editor.takeBack();
    expect(whenOf(bread)).toMatchObject(on(today));
  });

  it("keeps how long it lasts", () => {
    const film = add("Film", { when: on(`${today}T18:00`, `${today}T20:15`) });

    drop(film, { over: "hours", day: thursday, at: 1140 });

    expect(whenOf(film)).toMatchObject(on(`${thursday}T19:00`, `${thursday}T21:15`));
  });

  it("loses its time on a day's heading, and keeps it on a day of the month", () => {
    const film = add("Film", { when: on(`${today}T18:00`, `${today}T20:15`) });

    drop(film, { over: "month", day: thursday });
    expect(whenOf(film)).toMatchObject(on(`${thursday}T18:00`, `${thursday}T20:15`));

    drop(film, { over: "heading", day: thursday });
    expect(whenOf(film)).toMatchObject(on(thursday));
  });

  it("gets a date from a page when it had none, and shows it there", () => {
    const shelf = add("Fix the shelf");

    drop(shelf, { over: "heading", day: thursday }, new Paper(device.home, device.home));

    expect(whenOf(shelf)).toMatchObject(on(thursday));
    expect(said()).toBeUndefined();
    expect(spoken()).toBe("“Fix the shelf” is on Thu 24 Dec");
  });

  it("goes just this once when it repeats", () => {
    const morning = on(`${today}T08:00`, `${today}T09:00`);
    const plants = add("Water the plants", { when: morning, repeat: "FREQ=DAILY" });

    drop(plants, { over: "hours", day: today, at: 1080 });

    expect(whenOf(plants)).toMatchObject(morning);
    expect(said()).toBe("“Water the plants” is today, 18:00, just this once");
  });

  it("goes with the others that are chosen, which one Undo brings back", () => {
    const bread = add("Bake bread", { when: on(today) });
    const shelf = add("Fix the shelf");
    holding.choose(list, bread);
    holding.toggle(shelf);

    drop(bread, { over: "heading", day: thursday });

    expect([bread, shelf].map(whenOf)).toMatchObject([on(thursday), on(thursday)]);
    expect(said()).toBe("2 lines are on Thu 24 Dec");
    messages.take();
    expect(whenOf(bread)).toMatchObject(on(today));
    expect(whenOf(shelf)).toBeUndefined();
  });

  it("is out of sight once a week only counts it among the tasks of another day", () => {
    const bread = add("Bake bread", { when: on(today) });

    drop(bread, { over: "heading", day: thursday });

    expect(said()).toBe("“Bake bread” is on Thu 24 Dec");
    messages.take();
    expect(whenOf(bread)).toMatchObject(on(today));
  });

  it("gives all its dates the time when it repeats without one", () => {
    const repeat = "FREQ=WEEKLY;BYDAY=TU";
    const plants = add("Water the plants", { when: on(today), repeat });

    drop(plants, { over: "hours", day: today, at: 600 });
    expect(said()).toBe("“Water the plants” is now every Tuesday, 10:00");
    expect(messages.shown.get()?.offers.map(({ title }) => title)).toEqual(["Undo"]);
    expect(whenOf(plants)).toMatchObject(on(`${today}T10:00`, `${today}T11:00`));

    messages.take();
    expect(whenOf(plants)).toMatchObject(on(today));
    drop(plants, { over: "hours", day: thursday, at: 600 });
    expect(said()).toBe(
      "“Water the plants” is on Thu 24 Dec, just this once, and now always at 10:00",
    );
    expect(whenOf(plants)).toMatchObject(on(`${today}T10:00`, `${today}T11:00`));

    messages.take();
    expect(whenOf(plants)).toMatchObject(on(`${thursday}T10:00`, `${thursday}T11:00`));
  });

  it("leaves a date on the day it moved to when they all get a time", () => {
    const repeat = "FREQ=WEEKLY;BYDAY=TU";
    const plants = add("Water the plants", { when: on(today), repeat });
    const [occurrence, moved] = ["2026-12-29", "2026-12-30"];
    const value = { itemId: plants, occurrence, when: on(moved) };
    device.make(change({ case: "occurrenceSet", value }));

    drop(plants, { over: "hours", day: today, at: 600 });

    expect(device.view.historyOf(plants).changed).toMatchObject([
      { occurrence, when: on(`${moved}T10:00`, `${moved}T11:00`) },
    ]);
  });

  it("is in sight on another day of a week that names it, at an hour or above them", () => {
    const [bread, visit] = [add("Bake bread", { when: on(today) }), add("Visit", { task: false })];

    drop(bread, { over: "hours", day: thursday, at: 600 });
    expect(said()).toBeUndefined();
    expect(spoken()).toBe("“Bake bread” is on Thu 24 Dec, 10:00");
    drop(visit, { over: "heading", day: thursday });
    expect(said()).toBeUndefined();
    expect(spoken()).toBe("“Visit” is on Thu 24 Dec");
  });

  it("is in sight in a month only while the day has room for its name", () => {
    const visit = add("Visit", { task: false, when: on(today) });
    const full = "2026-12-25";
    const stops = [addRoom(thursday, "any"), addRoom(full, "lasting")];

    drop(visit, { over: "month", day: thursday });
    expect(spoken()).toBe("“Visit” is on Thu 24 Dec");
    device.editor.takeBack();
    drop(visit, { over: "month", day: full });
    expect(said()).toBe("“Visit” is on Fri 25 Dec");
    for (const stop of stops) stop();
  });

  it("is in sight in a full month when it lasts several days, unless that names nothing", () => {
    const trip = add("Trip", { task: false, when: on(today, thursday) });
    const month = { over: "month", day: "2026-12-28" } as const;

    const leavesFull = addRoom(month.day, "lasting");
    drop(trip, month);
    expect(said()).toBeUndefined();
    expect(spoken()).toContain("“Trip” is");
    leavesFull();
    device.editor.takeBack();
    const leavesSmall = addRoom(month.day, "none");
    drop(trip, month);
    expect(said()).toContain("“Trip” is");
    leavesSmall();
  });

  it("is only on a day when it's a bill", () => {
    const itemId = newId();
    const budget = { kind: BudgetKind.EXPENSE };
    const value = { itemId, parentId: device.budget, title: "Rent", when: on(today), budget };
    device.make(change({ case: "itemCreate", value }));
    holding.lift(list, itemId);

    expect(holding.goesOn({ over: "hours", day: thursday, at: 600 })).toBeNull();
  });
});

describe("rows chosen on a day's list and put on another day", () => {
  const choose = (...ids: string[]) => {
    const [first = "", ...others] = ids;
    holding.choose(list, first);
    for (const id of others) holding.toggle(id);
  };

  it("go there at the time they were at, and one Undo brings them back", () => {
    const bread = add("Bake bread", { when: on(today) });
    const film = add("Film", { when: on(`${today}T18:00`, `${today}T20:15`) });
    choose(bread, film);

    holding.putOn(thursday);

    expect(whenOf(bread)).toMatchObject(on(thursday));
    expect(whenOf(film)).toMatchObject(on(`${thursday}T18:00`, `${thursday}T20:15`));
    expect(said()).toBe("2 lines are on Thu 24 Dec");
    expect(holding.chosen.get()).toBeNull();
    messages.take();
    expect(whenOf(bread)).toMatchObject(on(today));
    expect(whenOf(film)).toMatchObject(on(`${today}T18:00`, `${today}T20:15`));
  });

  it("go just this once when one repeats, and the message offers to move them all", () => {
    const plants = add("Water the plants", { when: on(today), repeat: "FREQ=WEEKLY;BYDAY=TU" });
    choose(plants);

    holding.putOn(thursday);

    expect(whenOf(plants)).toMatchObject(on(today));
    expect(said()).toBe("“Water the plants” is on Thu 24 Dec, just this once");
    expect(messages.shown.get()?.offers.map(({ title }) => title)).toContain("Move them all");
  });

  it("give all the dates of one that repeats their first time, dropped at an hour", () => {
    const bread = add("Bake bread", { when: on(today) });
    const plants = add("Water the plants", { when: on(today), repeat: "FREQ=WEEKLY;BYDAY=TU" });
    choose(bread, plants);

    drop(bread, { over: "hours", day: today, at: 600 });

    const morning = on(`${today}T10:00`, `${today}T11:00`);
    expect([bread, plants].map(whenOf)).toMatchObject([morning, morning]);
    expect(said()).toBe("2 lines are today, 10:00");
  });

  it("say how many of them go just this once", () => {
    const bread = add("Bake bread", { when: on(today) });
    const plants = add("Water the plants", { when: on(today), repeat: "FREQ=WEEKLY;BYDAY=TU" });
    choose(bread, plants);

    holding.putOn(thursday);

    expect(said()).toBe("2 lines are on Thu 24 Dec, 1 of them just this once");
  });

  it("leave alone those that are on that day already", () => {
    const late = add("Return the books", { when: on("2026-12-19") });
    const plants = add("Water the plants", { when: on(today), repeat: "FREQ=WEEKLY;BYDAY=TU" });
    choose(late, plants);

    holding.putOn(today);

    expect(whenOf(late)).toMatchObject(on(today));
    expect(said()).toBeUndefined();
    expect(spoken()).toBe("“Return the books” is today");
  });

  it("have a day in common only when they're all on it", () => {
    const [bread, shelf] = [
      add("Bake bread", { when: on(today) }),
      add("Fix", { when: on(today) }),
    ];
    const late = add("Return the books", { when: on("2026-12-19") });
    choose(bread, shelf);
    expect(holding.days).toEqual({ first: today, last: today });

    holding.toggle(late);
    expect(holding.days).toBeNull();
  });

  it("have no day while one of them has no date", () => {
    choose(add("Fix the shelf"));

    expect(holding.days).toBeNull();
  });

  it("no longer show a month once they went, or once others are chosen", () => {
    const [bread, shelf] = [
      add("Bake bread", { when: on(today) }),
      add("Fix", { when: on(today) }),
    ];
    choose(bread);
    holding.dating.set(true);

    holding.toggle(shelf);
    expect(holding.dating.get()).toBe(false);

    holding.dating.set(true);
    holding.putOn(thursday);
    expect(holding.dating.get()).toBe(false);
  });
});

describe("a row of Today held over what opens its hours", () => {
  const rests = 400;
  const opener = () => {
    const opens = { open: vi.fn() };
    return { ...opens, over: { opens } };
  };

  it("opens them once it rests there, still held, and gets the hour it's let go at", () => {
    const { over, open } = opener();
    const bread = add("Bake bread", { when: on(today) });
    holding.lift(list, bread);

    holding.hover(over);
    expect(open).not.toHaveBeenCalled();
    vi.advanceTimersByTime(rests);
    expect(open).toHaveBeenCalledOnce();
    expect(holding.held.get()?.id).toBe(bread);
    expect(holding.isOnHours.get()).toBe(true);

    holding.hover({ on: { over: "hours", day: today, at: 870 } });
    holding.letGo(true);
    expect(whenOf(bread)).toMatchObject(on(`${today}T14:30`, `${today}T15:30`));
    expect(holding.isOnHours.get()).toBe(false);
  });

  it("doesn't when it only passes over it, or is let go there", () => {
    const { over, open } = opener();
    const bread = add("Bake bread", { when: on(today) });
    holding.lift(list, bread);
    holding.hover(over);
    vi.advanceTimersByTime(rests / 4);
    holding.hover(null);
    vi.advanceTimersByTime(rests);

    holding.hover(over);
    holding.letGo(true);
    vi.advanceTimersByTime(rests);

    expect(open).not.toHaveBeenCalled();
    expect(whenOf(bread)).toMatchObject(on(today));
  });

  it("changes nothing when it's let go beside the hours, and has nothing to say", () => {
    const { over } = opener();
    const { habits } = device.view;
    const run = newId();
    const value = { itemId: run, parentId: habits?.id ?? "", position: "a0", title: "Run" };
    device.make(change({ case: "itemCreate", value: { ...value, task: true, when: on(today) } }));
    holding.lift(list, run);
    holding.hover(over);
    vi.advanceTimersByTime(rests);

    holding.letGo(true);

    expect(whenOf(run)).toMatchObject(on(today));
    expect(said()).toBeUndefined();
    expect(holding.isOnHours.get()).toBe(false);
  });
});
