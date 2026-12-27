import { change, changeTick, changeWhen, documentRows, isGoingOn, newId } from "@foyer/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messages } from "../src/frame/messages";
import { HabitsPaper } from "../src/habits/habits-paper";
import { deletePage } from "../src/household/deleting";
import { typeName, typeOf, typesFor } from "../src/writing/line-types";
import { Paper } from "../src/writing/paper";
import { PretendDevice, today } from "./pretend-device";

const pause = 2_000;

let device: PretendDevice;
let paper: HabitsPaper;

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 22, 9) });
  device = await new PretendDevice("/habits").open();
  device.places.goTo([{ id: "habits", way: "place" }]);
  paper = new HabitsPaper(device.habits);
  device.editor.shown(paper);
});
afterEach(async () => {
  messages.drop();
  await device.close();
  vi.useRealTimers();
});

const names = () =>
  paper.rowsIn(device.view).map((row) => (row.is === "item" ? row.item.title : "?"));
const colourOf = (id: string) => device.found(id)?.habit?.colour;
const undo = () => messages.shown.get()?.offers[0]?.go();
const says = () => messages.shown.get()?.words ?? null;

function habit(title: string, ...days: string[]): string {
  device.editor.add(paper);
  device.type(title);
  const id = device.editor.on.get()?.id ?? "";
  device.editor.stop();
  device.make(...days.map((day) => changeTick(id, day, true, today)));
  return id;
}

function pageOf(id: string): Paper {
  const page = new Paper(id, id);
  device.places.open(id, "row");
  device.editor.shown(page);
  return page;
}

describe("adding habits", () => {
  it("adds one after another at the end, each in a colour used least", () => {
    const read = habit("Read");
    device.editor.add(paper);
    device.type("Run");
    device.editor.press("Enter", false);
    device.type("Stretch");
    device.editor.stop();
    expect(names()).toEqual(["Read", "Run", "Stretch"]);
    const ids = paper.rowsIn(device.view).map(({ id }) => id);
    expect(ids[0]).toBe(read);
    expect(new Set(ids.map(colourOf)).size).toBe(3);
  });

  it("adds them while the household can't be reached", () => {
    device.drop();
    habit("Read");
    expect(names()).toEqual(["Read"]);
    expect(says()).toBeNull();
  });

  it("leaves nothing of one without a name", () => {
    device.editor.add(paper);
    device.type("R");
    vi.advanceTimersByTime(pause);
    const on = device.editor.on.get();
    if (on) device.editor.type(on.id, "", 0);
    device.editor.stop();
    expect(names()).toEqual([]);
  });

  it("is always a habit, and never goes to a space", () => {
    device.editor.add(paper);
    device.type("Read");
    const on = device.editor.on.get();
    if (!on) throw new Error("Nobody types");
    expect(typeName(typeOf(device.view, on))).toBe("Habit");
    expect(typesFor(device.view, on)).toEqual(["habit"]);
    device.editor.stop();
    device.editor.moves.send([on.id], device.home);
    expect(says()).toBe("Habits stay in Habits");
    expect(device.found(on.id)?.parentId).toBe(device.habits);
  });

  it("takes nothing in from elsewhere", () => {
    const itemId = newId();
    const value = { itemId, parentId: device.home, position: "a5", title: "Bread", task: true };
    device.make(change({ case: "itemCreate", value }));
    expect(device.editor.moves.canPutAtEnd([itemId], device.habits)).toBe(false);
    expect(device.editor.moves.canPutAtEnd([itemId], habit("Read"))).toBe(true);
  });
});

describe("the name of a habit", () => {
  it("comes back once someone leaves it empty", () => {
    const read = habit("Read");
    const page = pageOf(read);
    device.editor.goTo({ paper: page, id: read, parentId: device.habits, isTitle: true }, 4);
    for (let letter = 0; letter < 4; letter += 1)
      device.editor.type(read, "Read".slice(0, 3 - letter), 3 - letter);
    device.editor.stop();
    expect(device.found(read)?.title).toBe("Read");
  });
});

describe("the order of habits", () => {
  it("changes as someone moves them", () => {
    const [read, , run] = [habit("Read"), habit("Stretch"), habit("Run")];
    device.editor.moves.step(paper, [run], "up");
    expect(names()).toEqual(["Read", "Run", "Stretch"]);
    device.editor.moves.step(paper, [read], "down");
    expect(names()).toEqual(["Run", "Read", "Stretch"]);
  });

  it("passes over those that were deleted", () => {
    const [, piano, run] = [habit("Read"), habit("Piano", today), habit("Run")];
    device.editor.moves.delete([piano]);
    device.editor.moves.step(paper, [run], "up");
    expect(names()).toEqual(["Run", "Read"]);
  });
});

describe("deleting a habit", () => {
  it("keeps the days it was done, and says so", () => {
    const read = habit("Read", "2026-12-20", today);
    const item = device.found(read);
    if (!item) throw new Error("There's no habit");
    const [row] = documentRows(device.habits, [item], []);
    if (row) device.make(...changeWhen(row, { starts: today, ends: "", timeZone: "" }, null));
    device.editor.moves.delete([read]);

    expect(names()).toEqual([]);
    expect(says()).toBe("“Read” is deleted. Its days stay in the quilt");
    const ended = device.found(read);
    expect(ended && isGoingOn(ended)).toBe(false);
    expect(ended?.when).toBeUndefined();
    expect(device.view.ticksOf(read)).toHaveLength(2);

    undo();
    expect(names()).toEqual(["Read"]);
    expect(device.found(read)?.when?.starts).toBe(today);
  });

  it("takes away everything on its page, also what isn't one of its rows", () => {
    const read = habit("Read", today);
    const itemId = newId();
    const club = { itemId, parentId: read, title: "Book club", when: { starts: today } };
    device.make(change({ case: "itemCreate", value: club }));
    expect(device.view.rowsIn(read)).toEqual([]);

    device.editor.moves.delete([read], { from: paper });

    expect(device.found(itemId)).toBeUndefined();
    undo();
    expect(device.found(itemId)?.title).toBe("Book club");
  });

  it("leaves nothing of one that was never done", () => {
    const read = habit("Read");
    device.editor.moves.delete([read]);
    expect(says()).toBe("“Read” is deleted");
    expect(device.found(read)).toBeUndefined();
  });

  it("takes its days too once it's deleted for good", () => {
    const read = habit("Read", today);
    device.editor.moves.delete([read]);
    device.editor.moves.delete([read]);
    expect(says()).toBe("“Read” is deleted. Its days are too");
    expect(device.found(read)).toBeUndefined();
  });

  it("closes its page, which an undo opens again", () => {
    const read = habit("Read", today);
    pageOf(read);
    deletePage(device.editor, device.household, device.places, read);
    expect(device.places.place.get().trail).toHaveLength(1);
    undo();
    expect(device.places.place.get().trail).toMatchObject([{ id: "habits" }, { id: read }]);
  });

  it("can be started again, at the end of the others", () => {
    const read = habit("Read", today);
    habit("Run");
    device.editor.moves.delete([read]);
    device.editor.startHabitAgain(read);
    expect(names()).toEqual(["Run", "Read"]);
  });
});

it("gives a habit another colour, which can be undone", () => {
  const read = habit("Read");
  const before = colourOf(read);
  device.editor.setHabitColour(read, "berry");
  expect(colourOf(read)).toBe("berry");
  device.editor.takeBack();
  expect(colourOf(read)).toBe(before);
});
