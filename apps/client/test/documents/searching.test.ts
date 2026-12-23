import { type ChangeValue, change, newId, textOf } from "@foyer/shared/documents";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Found } from "../../src/documents/frame/library";
import { messages } from "../../src/documents/frame/messages";
import { addToInbox } from "../../src/documents/household/adding";
import { clock } from "../../src/documents/household/clock";
import { OpenedLately } from "../../src/documents/household/opened-lately";
import { searchIn } from "../../src/documents/household/searching";
import { PretendDevice, today } from "./pretend-device";

let device: PretendDevice;

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 22, 9) });
  device = await new PretendDevice("/new").open();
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

function write(parentId: string, text: string): string {
  const lineId = newId();
  const position = `a${device.view.rowsIn(parentId).length}`;
  const value = { lineId, parentId, position, kind: LineKind.TEXT, text };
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

const find = (words: string) => searchIn(device.view, clock.get(), words);
const nameOf = ({ id }: Found) => device.found(id)?.title ?? device.line(id)?.text ?? "";
const names = (words: string) => find(words).map(nameOf);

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
});

describe("a match in the words of a page", () => {
  it("says which line it is, the first one before the rest", () => {
    const manual = add("House manual");
    write(manual, "The boiler is in the kitchen.");
    const first = write(manual, "The water key is under the sink.");
    const second = write(manual, "Ask about the water bill.");
    write(add("Garden plan"), "Water the beds.");

    const lines = find("water").map(({ line }) => line?.id);
    expect(lines).toHaveLength(3);
    expect(lines.indexOf(first)).toBeLessThan(2);
    expect(lines.at(-1)).toBe(second);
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
});

describe("the Budget in search", () => {
  it("finds its headings by their own names", () => {
    const lineId = newId();
    const text = textOf("Housing");
    const budgetKind = BudgetKind.EXPENSE;
    const value = { lineId, parentId: device.budget, position: "a1", kind: LineKind.HEADING, text };
    make(change({ case: "lineCreate", value: { ...value, budgetKind } }));

    expect(find("hous")).toMatchObject([{ id: lineId, inName: { from: 0, to: 4 } }]);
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
    const gone = add("Gone");
    for (const id of [device.inbox, device.budget, garden, beds, gone, device.home]) {
      opened.note(id);
    }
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
