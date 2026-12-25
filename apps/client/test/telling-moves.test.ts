import { change, newId } from "@foyer/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messages } from "../src/frame/messages";
import { Paper } from "../src/writing/paper";
import { PretendDevice, today } from "./pretend-device";

const thursday = "2026-12-24";

let device: PretendDevice;
let home: Paper;
let garden: string;
let mine: string;

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 22, 9) });
  device = await new PretendDevice("/").open();
  home = new Paper(device.home, device.home);
  garden = addSpace("Garden", true);
  mine = addSpace("Kyoto trip", false);
});
afterEach(async () => {
  messages.drop();
  await device.close();
  vi.useRealTimers();
});

const moves = () => device.editor.moves;
const said = () => messages.shown.get()?.words;
const spoken = () => messages.spoken.get()?.words;
const inside = (id: string) =>
  device.view.rowsIn(id).map((row) => (row.is === "item" ? row.item.title : row.line.text));

function addSpace(name: string, shared: boolean): string {
  const spaceId = newId();
  device.make(change({ case: "spaceCreate", value: { spaceId, name, colour: "teal" } }));
  if (shared) device.make(change({ case: "spaceSetShared", value: { spaceId, shared } }));
  return spaceId;
}

function add(title: string, { parentId = device.home, day = "" } = {}): string {
  const itemId = newId();
  const position = `a${device.view.rowsIn(parentId).length}`;
  const when = day ? { when: { starts: day, ends: "", timeZone: "" } } : {};
  const value = { itemId, parentId, position, title, task: true, ...when };
  device.make(change({ case: "itemCreate", value }));
  return itemId;
}

function isOnlySpoken(words: string) {
  expect(said()).toBeUndefined();
  expect(spoken()).toBe(words);
}

function isShown(words: string) {
  expect(spoken()).toBeUndefined();
  expect(said()).toBe(words);
  expect(messages.shown.get()?.offers.map(({ title }) => title)).toEqual(["Undo"]);
}

describe("moving rows on a page", () => {
  it("is only spoken when they go up, down, inside something or out of it", () => {
    const [shelf, screws] = [add("Shelf"), add("Screws")];

    moves().step(home, [screws], "up");
    isOnlySpoken("“Screws” moved up");
    moves().step(home, [screws], "down");
    isOnlySpoken("“Screws” moved down");
    moves().putInside(home, [screws]);
    expect(inside(shelf)).toEqual(["Screws"]);
    isOnlySpoken("“Screws” is inside “Shelf”");
    moves().takeOut([screws]);
    expect(inside(device.home)).toEqual(["Shelf", "Screws"]);
    isOnlySpoken("“Screws” is out of “Shelf”");
  });

  it("is only spoken when they're dropped somewhere else on it, or inside something there", () => {
    const [shelf, screws] = [add("Shelf"), add("Screws")];

    moves().land(home, [screws], { parentId: device.home, after: null });
    isOnlySpoken("“Screws” moved");
    moves().land(home, [screws], { parentId: shelf, after: null });
    isOnlySpoken("“Screws” is inside “Shelf”");
  });

  it("is shown when they go too deep for the page to show them", () => {
    const shelf = add("Shelf");
    const screws = add("Screws", { parentId: shelf });
    const washers = add("Washers", { parentId: shelf });
    home.unfold(shelf);

    moves().putInside(home, [washers]);

    expect(inside(screws)).toEqual(["Washers"]);
    isShown("“Washers” is inside “Screws”");
    messages.take();
    expect(inside(shelf)).toEqual(["Screws", "Washers"]);
  });

  it("takes away a message about what was done before", () => {
    const [shelf, screws] = [add("Shelf"), add("Screws")];
    moves().delete([shelf]);
    isShown("“Shelf” is deleted");
    add("Washers");

    moves().step(home, [screws], "down");

    isOnlySpoken("“Screws” moved down");
  });
});

describe("dropping rows on the page beside", () => {
  it("is only spoken when the same people see them there", () => {
    const rake = add("Rake");

    moves().land(new Paper(garden, garden), [rake], { parentId: garden, after: null }, home);

    expect(inside(garden)).toEqual(["Rake"]);
    isOnlySpoken("“Rake” is in Garden");
  });

  it("is shown when that changes who sees them", () => {
    const [rake, visa] = [add("Rake"), add("Visa", { parentId: mine })];
    const trip = new Paper(mine, mine);

    moves().land(trip, [rake], { parentId: mine, after: null }, home);
    isShown("“Rake” is in Kyoto trip, which only you see");
    messages.take();
    expect(inside(device.home)).toEqual(["Rake"]);

    moves().land(home, [visa], { parentId: device.home, after: null }, trip);
    isShown("“Visa” is in Home, which everyone sees");
  });

  it("is shown when they're done, and the page beside leaves out what's done", () => {
    const rake = add("Rake");
    device.editor.tick(rake, "", true);
    vi.advanceTimersByTime(5_000);
    device.make(change({ case: "spaceSetShowDone", value: { spaceId: garden, showDone: false } }));

    moves().land(new Paper(garden, garden), [rake], { parentId: garden, after: null }, home);

    isShown("“Rake” is in Garden");
  });
});

describe("sending something to another space", () => {
  it("is shown when it leaves the page", () => {
    const rake = add("Rake");

    moves().send([rake], garden, { from: home });

    isShown("“Rake” is in Garden");
    messages.take();
    expect(inside(device.home)).toEqual(["Rake"]);
  });

  it("is only spoken from Today and from its own page, which show its new space", () => {
    const rake = add("Rake", { day: today });

    moves().send([rake], garden, { from: new Paper("today", "today", { day: today }) });
    isOnlySpoken("“Rake” is in Garden");
    moves().send([rake], device.home, { from: new Paper(rake, rake) });
    isOnlySpoken("“Rake” is in Home");
  });

  it("is shown on Today when that changes who sees any of them", () => {
    const list = new Paper("today", "today", { day: today });
    const rake = add("Rake", { day: today });
    const visa = add("Visa", { parentId: mine, day: today });

    moves().send([rake, visa], garden, { from: list });

    isShown("2 lines are in Garden, which everyone sees");
  });
});

describe("picking a space in the toolbar", () => {
  function pickSpace(paper: Paper, id: string, spaceId: string, isTitle = false) {
    device.editor.shown(paper);
    const parentId = device.found(id)?.parentId ?? "";
    device.editor.enter({ paper, id, parentId, isTitle }, 0, 0);
    device.editor.moveTo(spaceId);
  }

  it("is only spoken on Today while the same people see it, and goes on there", () => {
    const rake = add("Rake", { day: today });

    pickSpace(new Paper("today", "today", { day: today }), rake, garden);

    expect(device.found(rake)?.spaceId).toBe(garden);
    expect(device.editor.on.get()?.id).toBe(rake);
    isOnlySpoken("“Rake” is in Garden");
  });

  it("is shown on Today when that changes who sees it, with a way back", () => {
    const visa = add("Visa", { parentId: mine, day: today });

    pickSpace(new Paper("today", "today", { day: today }), visa, garden);
    isShown("“Visa” is in Garden, which everyone sees");
    messages.take();

    expect(device.found(visa)?.spaceId).toBe(mine);
  });

  it("says nothing for a new task on Today that has no name yet", () => {
    const list = new Paper("today", "today", { day: today });
    device.editor.shown(list);
    device.editor.add(list);
    const { id = "" } = device.editor.on.get() ?? {};
    device.editor.moveTo(garden);
    device.type("Rake");
    device.editor.stop();

    expect(device.found(id)).toMatchObject({ title: "Rake", spaceId: garden });
    expect(said()).toBeUndefined();
  });

  it("is only spoken on its own page, unless that changes who sees it", () => {
    const rake = add("Rake");
    const page = new Paper(rake, rake);

    pickSpace(page, rake, garden, true);
    isOnlySpoken("“Rake” is in Garden");
    pickSpace(page, rake, mine, true);
    isShown("“Rake” is in Kyoto trip, which only you see");
  });

  it("is shown for a line that leaves the page", () => {
    const rake = add("Rake");

    pickSpace(home, rake, garden);

    isShown("“Rake” is in Garden");
  });
});

describe("dropping something on Today", () => {
  it("is only spoken from a page that keeps it, and shown from another day's list", () => {
    const rake = add("Rake", { day: thursday });

    moves().putOnToday(home, [rake]);
    expect(device.found(rake)?.when?.starts).toBe(today);
    isOnlySpoken("“Rake” is on Today");

    device.editor.takeBack();
    moves().putOnToday(new Paper(thursday, thursday, { day: thursday }), [rake]);
    isShown("“Rake” is on Today");
  });
});
