import { type ChangeValue, change, newId, textOf } from "@foyer/shared";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Found } from "../src/frame/library";
import { messages } from "../src/frame/messages";
import { addToInbox } from "../src/household/adding";
import { clock } from "../src/household/clock";
import { OpenedLately } from "../src/household/opened-lately";
import { type FoundByMeaning, searchFor, searchIn } from "../src/household/searching";
import { PretendDevice, today } from "./pretend-device";

let device: PretendDevice;

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 22, 9) });
  device = await new PretendDevice("/").open();
});
afterEach(async () => {
  messages.drop();
  await device.close();
  vi.useRealTimers();
});

const make = (made: ChangeValue) => device.make(made);

function add(title: string, { inside = device.home, task = false } = {}): string {
  vi.advanceTimersByTime(1);
  const itemId = newId();
  const position = `a${device.view.rowsIn(inside).length}`;
  make(change({ case: "itemCreate", value: { itemId, parentId: inside, position, title, task } }));
  return itemId;
}

function addHabit(title: string): string {
  const itemId = newId();
  const position = `a${device.view.rowsIn(device.habits).length}`;
  const value = { itemId, parentId: device.habits, position, title, habit: { colour: "moss" } };
  make(change({ case: "itemCreate", value }));
  return itemId;
}

function write(parentId: string, text: string): string {
  const lineId = newId();
  const position = `a${device.view.rowsIn(parentId).length}`;
  const value = { lineId, parentId, position, kind: LineKind.TEXT, text };
  make(change({ case: "lineCreate", value }));
  return lineId;
}

function addPicture(parentId: string, caption: string, words: string): string {
  const lineId = newId();
  const picture = { pictureId: newId(), width: 1200, height: 1600 };
  const value = { id: lineId, parentId, spaceId: device.home, position: "a5", text: caption };
  device.send({ case: "line", value: { ...value, kind: LineKind.PICTURE, picture, words } });
  return lineId;
}

function writeHeading(name: string): string {
  const lineId = newId();
  const place = { parentId: device.budget, position: "a1", kind: LineKind.HEADING };
  const value = { ...place, lineId, text: textOf(name), budgetKind: BudgetKind.EXPENSE };
  make(change({ case: "lineCreate", value }));
  return lineId;
}

function makeSpace(name: string): string {
  const spaceId = newId();
  make(change({ case: "spaceCreate", value: { spaceId, name, colour: "teal" } }));
  return spaceId;
}

function tick(itemId: string) {
  const value = { tickId: newId(), itemId, occurrence: "", today };
  make(change({ case: "itemTick", value }));
}

const find = (words: string, ...byMeaning: FoundByMeaning[]) =>
  searchIn(device.view, clock.get(), words, byMeaning);
const near = (itemId: string, lineId = ""): FoundByMeaning => ({ itemId, lineId, picked: false });
const picked = (itemId: string, lineId = ""): FoundByMeaning => ({ itemId, lineId, picked: true });
const nameOf = ({ id }: Found) => device.found(id)?.title ?? device.line(id)?.text ?? "";
const names = (words: string, ...byMeaning: FoundByMeaning[]) =>
  find(words, ...byMeaning).map(nameOf);

/** What a result shows with what it marks in brackets. */
function shown({ line, ...found }: Found): string {
  const words = line?.words ?? nameOf(found);
  const { from, to } = line?.at ?? found.inName ?? { from: 0, to: 0 };
  return `${words.slice(0, from)}[${words.slice(from, to)}]${words.slice(to)}`;
}

describe("what search finds", () => {
  it("starts at the second letter", () => {
    add("Goose");

    expect(names("g")).toEqual([]);
    expect(names(" g ")).toEqual([]);
    expect(names("go")).toEqual(["Goose"]);
  });

  it("finds words whatever their accents and capitals, and marks them as they're written", () => {
    add("Café con Íñigo");
    add("Cafe\u0301 for two");

    expect(find("CAFE").map(shown)).toEqual(["[Cafe\u0301] for two", "[Café] con Íñigo"]);
    expect(find("inigo").map(shown)).toEqual(["Café con [Íñigo]"]);
    expect(find("café  con").map(shown)).toEqual(["[Café con] Íñigo"]);
  });

  it("puts names that start with it first, then names that say it further on, then words", () => {
    const menu = add("Dinner menu");
    write(menu, "Goose, red cabbage and potatoes.");
    add("Mongoose book");
    add("Order the goose");
    add("Goose fat");

    expect(names("goose")).toEqual([
      "Goose fat",
      "Order the goose",
      "Mongoose book",
      "Dinner menu",
    ]);
  });

  it("looks inside a word only from the third letter", () => {
    add("Mongoose book");

    expect(names("go")).toEqual([]);
    expect(names("goo")).toEqual(["Mongoose book"]);
  });

  it("puts spaces before items with the same words", () => {
    makeSpace("Garden");
    add("Garden chairs");

    expect(names("garden")).toEqual(["Garden", "Garden chairs"]);
  });

  it("finds the Inbox by its name and by its words", () => {
    write(device.inbox, "Marta’s sister is allergic to nuts");

    expect(find("inbox").map(({ id }) => id)).toEqual([device.inbox]);
    expect(find("nuts")).toMatchObject([{ id: device.inbox }]);
  });

  it("puts done tasks later, and what's archived last", () => {
    const attic = makeSpace("Attic");
    add("Paint the attic", { inside: attic });
    tick(add("Paint the door", { task: true }));
    write(add("Colours"), "Paint is in the shed");
    add("Repaint the fence");
    make(change({ case: "spaceSetArchived", value: { spaceId: attic, archived: true } }));

    expect(names("paint")).toEqual([
      "Repaint the fence",
      "Colours",
      "Paint the door",
      "Paint the attic",
    ]);
  });

  it("leaves out what's deleted", () => {
    const goose = add("Goose");
    make(change({ case: "delete", value: { id: goose } }));

    expect(names("goose")).toEqual([]);
  });

  it("finds Habits and what's in them, but not a habit someone deleted", () => {
    const [read, run] = [addHabit("Read outside"), addHabit("Run outside")];
    make(change({ case: "habitSetEnded", value: { itemId: run, ended: true } }));

    expect(find("habits").map(({ id }) => id)).toEqual([device.habits]);
    expect(names("outside", near(run), near(read))).toEqual(["Read outside"]);
  });

  it("leaves the daily puzzle out, which has no page of its own to link to", () => {
    const place = { parentId: device.habits, spaceId: device.habits };
    const habit = { colour: "plum", puzzle: {} };
    const puzzle = { id: newId(), ...place, title: "Daily puzzle", habit };
    device.send({ case: "item", value: puzzle });
    expect(device.view.puzzle?.id).toBe(puzzle.id);
    expect(names("puzzle")).toEqual([]);
  });
});

describe("a match in the words of a page", () => {
  it("shows the page once, at the first line that says it", () => {
    const manual = add("House manual");
    write(manual, "The boiler is in the kitchen.");
    const first = write(manual, "The water key is under the sink.");
    write(manual, "Ask about the water bill.");

    expect(find("water")).toMatchObject([{ id: manual, line: { id: first } }]);
  });

  it("shows only the name when that says it too", () => {
    const manual = add("Water");
    write(manual, "The water key is under the sink.");

    expect(find("water")).toEqual([{ id: manual, inName: { from: 0, to: 5 } }]);
  });

  it("shows the words around it, cut between words", () => {
    const page = add("Christmas plans");
    write(
      page,
      "Six of us on Christmas Eve, at ours. Marta brings the dessert, so we only need the goose and the wine, and someone has to fetch the chairs from the cellar before lunch.",
    );

    const [found] = find("goose").map(shown);
    expect(found).toMatch(/^….*\[goose\] and the wine.*…$/);
    expect(found?.length).toBeLessThan(90);
  });

  it("reads through styles, and the names of what it links to", () => {
    const manual = add("House manual");
    const page = add("Keys");
    write(page, `**Ask** Leo, or see [](item:${manual})`);

    expect(find("ask leo").map(shown)).toEqual(["[Ask Leo], or see House manual"]);
    expect(find("manual").map(shown)).toContain("Ask Leo, or see House [manual]");
  });

  it("reads the names of the Inbox and the Budget, which the app gives them", () => {
    const page = add("Keys");
    write(page, `First in [](item:${device.inbox}), then in [](item:${device.budget})`);

    expect(find("first in inbox").map(shown)).toEqual(["[First in Inbox], then in Budget"]);
    expect(find("then in budget").map(shown)).toEqual(["First in Inbox, [then in Budget]"]);
  });
});

describe("a match in the words of a picture", () => {
  const receipt = "FERRETERÍA LÓPEZ\nCafetera italiana 14,95 €\nTOTAL 14,95 €";

  it("shows the picture's page with what it says around the match, also with no connection", () => {
    const things = add("Guarantees");
    const line = addPicture(things, "The new pot", receipt);
    device.drop();

    const found = find("cafetera");
    expect(found).toMatchObject([{ id: things, line: { id: line } }]);
    expect(found.map(shown)).toEqual([
      "FERRETERÍA LÓPEZ [Cafetera] italiana 14,95 € TOTAL 14,95 €",
    ]);
  });

  it("goes on from one line of it to the next", () => {
    addPicture(add("Guarantees"), "", receipt);

    expect(find("lopez cafe").map(shown)).toEqual([
      "FERRETERÍA [LÓPEZ Cafe]tera italiana 14,95 € TOTAL 14,95 €",
    ]);
  });

  it("shows the caption instead when that says it too", () => {
    addPicture(add("Guarantees"), "Cafetera de Marta", receipt);

    expect(find("cafetera").map(shown)).toEqual(["[Cafetera] de Marta"]);
  });

  it("comes after names that say it, with the lines that do", () => {
    add("Order a cafetera");
    addPicture(add("Guarantees"), "", receipt);

    expect(names("cafetera")).toEqual(["Order a cafetera", "Guarantees"]);
  });
});

describe("what came after someone typed", () => {
  const search = (typed: string, ...byMeaning: FoundByMeaning[]) =>
    searchFor(typed, device.household.view, async () => byMeaning);
  const { signal } = new AbortController();

  it("is found by its words, at the line that has them", () => {
    const garden = add("Garden");
    const finds = search("shed door");
    expect(finds?.byWords()).toEqual([]);

    const line = write(garden, "The number is on the shed door");
    expect(finds?.byWords()).toMatchObject([{ id: garden, line: { id: line } }]);
  });

  it("is found by its meaning, at the line that's closest", async () => {
    const garden = add("Garden");
    const line = newId();
    const lists = await search("gardener", near(garden, line))?.withMeaning(signal);

    const value = { lineId: line, parentId: garden, position: "a0", kind: LineKind.TEXT };
    make(change({ case: "lineCreate", value: { ...value, text: "Call Rosa about the roses" } }));
    expect(lists?.()).toMatchObject([{ id: garden, line: { id: line } }]);
  });

  it("isn't looked for when too little was typed", () => {
    expect(search("s")).toBeNull();
  });
});

describe("what's found by meaning", () => {
  it("comes in one list with the words: names, picks, lines that say it, then what's near", () => {
    const [menu, sofa, chair, gift] = [add("Menu"), add("Sofa"), add("Chair"), add("Gift ideas")];
    write(menu, "Presents under the tree.");
    add("Wrap the presents");

    expect(names("presents", picked(gift), picked(sofa), near(chair))).toEqual([
      "Wrap the presents",
      "Gift ideas",
      "Sofa",
      "Menu",
      "Chair",
    ]);
  });

  it("moves up what the words found too, and shows it once, at the words", () => {
    const [menu, plan] = [add("Menu"), add("Plan")];
    const said = write(menu, "Presents under the tree.");
    write(plan, "Buy presents.");
    const other = write(menu, "Something for Leo.");

    const found = find("presents", picked(menu, other));
    expect(found.map(nameOf)).toEqual(["Menu", "Plan"]);
    expect(found[0]?.line?.id).toBe(said);
  });

  it("shows the line that's closest, cut short, with nothing marked", () => {
    const ryokan = add("Choose a ryokan");
    const line = write(ryokan, "Near the river, with a bath.");
    const long = write(ryokan, "A quiet room. ".repeat(20));

    expect(find("somewhere to sleep", near(ryokan, line))).toEqual([
      { id: ryokan, line: { id: line, words: "Near the river, with a bath." } },
    ]);
    const [cut] = find("somewhere to sleep", near(ryokan, long));
    expect(cut?.line?.words).toMatch(/^A quiet room\..*…$/);
    expect(cut?.line?.words.length).toBeLessThan(90);
  });

  it("puts done tasks later, and what's archived last, however close they are", () => {
    const attic = makeSpace("Attic");
    const tent = add("Tent", { inside: attic });
    const beds = add("Camp beds", { task: true });
    const cabin = add("Cabin");
    tick(beds);
    make(change({ case: "spaceSetArchived", value: { spaceId: attic, archived: true } }));

    expect(names("somewhere to sleep", picked(tent), picked(beds), near(cabin))).toEqual([
      "Cabin",
      "Camp beds",
      "Tent",
    ]);
  });

  it("leaves out what this device doesn't have, and a line that's gone", () => {
    const [sofa, gone] = [add("Sofa"), add("Gone")];
    const line = write(sofa, "The green one.");
    make(change({ case: "delete", value: { id: gone } }));
    make(change({ case: "delete", value: { id: line } }));

    expect(find("armchair", picked(newId()), picked(gone), near(sofa, line))).toEqual([
      { id: sofa },
    ]);
  });

  it("opens a heading of the Budget on its own page", () => {
    const heading = writeHeading("Housing");

    expect(find("rent", picked(device.budget, heading))).toEqual([{ id: heading }]);
  });
});

describe("the Budget in search", () => {
  it("finds its headings by their own names", () => {
    const heading = writeHeading("Housing");

    expect(find("hous")).toMatchObject([{ id: heading, inName: { from: 0, to: 4 } }]);
  });
});

describe("adding what someone searched for", () => {
  it("makes a task at the end of their Inbox, which can be undone", () => {
    add("Jumper", { inside: device.inbox, task: true });

    addToInbox(device.editor, device.household, " passport  photos ");
    const inInbox = () => device.view.rowsIn(device.inbox).map(({ id }) => device.found(id));
    expect(inInbox()).toMatchObject([
      { title: "Jumper" },
      { title: "Passport photos", task: true },
    ]);
    expect(messages.shown.get()?.words).toBe("“Passport photos” is in your Inbox");

    messages.take();
    expect(inInbox()).toMatchObject([{ title: "Jumper" }]);
  });
});

describe("what was opened lately", () => {
  const kept: { ids: string[] | null } = { ids: null };
  const load = () =>
    new OpenedLately({
      read: () => kept.ids,
      write: (ids) => {
        kept.ids = ids;
      },
    });
  beforeEach(() => {
    kept.ids = null;
  });

  it("is the last five pages, the last one first, once each", () => {
    const opened = load();
    const ids = ["One", "Two", "Three", "Four", "Five", "Six"].map((title) => add(title));
    for (const id of [...ids, ids[2] ?? ""]) opened.note(id);

    expect(opened.in(device.view).map((id) => device.found(id)?.title)).toEqual([
      "Three",
      "Six",
      "Five",
      "Four",
      "Two",
    ]);
  });

  it("leaves out what the menu always shows, what's archived and what's gone", () => {
    const opened = load();
    const garden = makeSpace("Garden");
    const beds = add("Beds", { inside: garden });
    const [gone, over] = [add("Gone"), addHabit("Over")];
    for (const id of [device.inbox, device.habits, garden, beds]) opened.note(id);
    expect(opened.in(device.view)).toEqual([beds, garden]);
    for (const id of [device.budget, gone, over, device.home]) opened.note(id);
    make(change({ case: "habitSetEnded", value: { itemId: over, ended: true } }));
    make(change({ case: "delete", value: { id: gone } }));
    make(change({ case: "spaceSetArchived", value: { spaceId: garden, archived: true } }));

    expect(opened.in(device.view)).toEqual([device.home]);
  });

  it("is still there when the app opens again, until someone signs out", () => {
    load().note(device.home);
    expect(load().in(device.view)).toEqual([device.home]);

    load().forget();
    expect(load().in(device.view)).toEqual([]);
  });
});
