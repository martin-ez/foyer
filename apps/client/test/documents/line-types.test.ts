import { change, newId, type WhenValue } from "@foyer/shared/documents";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messages } from "../../src/documents/frame/messages";
import { type LineType, typeName, typeOf, typesFor } from "../../src/documents/writing/line-types";
import { Paper } from "../../src/documents/writing/paper";
import { PretendDevice, today } from "./pretend-device";

const pause = 2_000;
const everything = [
  "Text",
  "Heading",
  "Small heading",
  "Bullets",
  "Numbers",
  "Task",
  "Link",
] as const;
const dated = { when: { starts: today, ends: "", timeZone: "" } };

let device: PretendDevice;
let paper: Paper;

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 22, 9) });
  device = await new PretendDevice("/new").open();
  device.places.goTo([{ id: device.home, way: "place" }]);
  paper = new Paper(device.home, device.home);
  device.editor.shown(paper);
});
afterEach(async () => {
  messages.drop();
  await device.close();
  vi.useRealTimers();
});

const on = () => {
  const now = device.editor.on.get();
  if (!now) throw new Error("Nobody types");
  return now;
};
const type = () => typeName(typeOf(device.view, on()));
const types = () => typesFor(device.view, on()).map(typeName);
const offered = () => device.editor.linking.get()?.choices.map(({ name }) => name) ?? null;
const says = () => messages.shown.get()?.words ?? null;
const rows = () => {
  const now = device.editor.on.get();
  return device.view.rowsIn(device.home).map((row) => {
    const words = row.is === "item" ? row.item.title : row.line.text;
    const is = row.is === "line" ? LineKind[row.line.kind] : row.item.task ? "task" : "item";
    return `${is} ${now?.id === row.id ? now.text : words}`;
  });
};

function keepItem(
  title: string,
  more: { task?: boolean; when?: WhenValue; icon?: string; parentId?: string } = {},
): string {
  const itemId = newId();
  const value = { itemId, parentId: device.home, position: "a5", title, task: true, ...more };
  device.make(change({ case: "itemCreate", value }));
  return itemId;
}

function keepLine(text: string, kind = LineKind.TEXT, parentId = device.home): string {
  const lineId = newId();
  device.make(
    change({ case: "lineCreate", value: { lineId, parentId, position: "a7", kind, text } }),
  );
  return lineId;
}

function keepElsewhere(title: string): string {
  return keepItem(title, { parentId: device.inbox });
}

function choose(chosen: LineType) {
  device.editor.openPanel("type");
  device.editor.turnInto(chosen);
}

function pickFirst() {
  device.editor.press("Enter", false);
}

const linkTo = (id: string) => `[](item:${id})`;

describe("the type of what someone is on", () => {
  it.each([
    [LineKind.TEXT, "Text"],
    [LineKind.HEADING, "Heading"],
    [LineKind.NUMBER, "Numbers"],
  ])("is the kind of a line of words: %i", (kind, name) => {
    device.tap(paper, keepLine("Rake", kind));
    expect(type()).toBe(name);
    expect(types()).toEqual(everything);
  });

  it("is a task, which can become anything while there's nothing else to it", () => {
    device.tap(paper, keepItem("Rake"));
    expect(type()).toBe("Task");
    expect(types()).toEqual(everything);
  });

  it.each<[string, () => string, string[]]>([
    ["a date", () => keepItem("Rake", dated), ["Task", "Event"]],
    ["an icon", () => keepItem("Rake", { icon: "cake" }), ["Task", "Page"]],
    [
      "something inside",
      () => {
        const id = keepItem("Rake");
        keepLine("Behind the shed", LineKind.TEXT, id);
        return id;
      },
      ["Task", "Page"],
    ],
    [
      "a link to it",
      () => {
        const id = keepItem("Rake");
        keepLine(linkTo(id), LineKind.TEXT, device.inbox);
        return id;
      },
      ["Task", "Page"],
    ],
  ])("is a task or not, and nothing else, with %s", (_, keep, choices) => {
    device.tap(paper, keep());
    expect(types()).toEqual(choices);
  });

  it("is a task or not on its own page and in a list of a day", () => {
    const id = keepItem("Rake");
    const own = new Paper(id, id);
    device.editor.shown(own);
    device.editor.goTo({ paper: own, id, parentId: device.home, isTitle: true }, 0);
    expect(types()).toEqual(["Task", "Page"]);

    const listed = new Paper("today", "today", { day: today });
    expect(typesFor(device.view, { id, isTitle: false, paper: listed }).map(typeName)).toEqual([
      "Task",
      "Page",
    ]);
  });

  it("is never a task on a Budget page, which holds only words", () => {
    const id = keepLine("Rake");
    const budget = new Paper(device.home, device.home, { onlyWords: true });
    device.editor.shown(budget);
    device.tap(budget, id);
    expect(types()).toEqual(everything.filter((name) => name !== "Task"));
  });

  it("goes from a task to an event and back, with its date", () => {
    const id = keepItem("Rake", dated);
    device.tap(paper, id);
    choose("event");
    expect(type()).toBe("Event");
    expect(on().panel).toBeNull();
    expect(device.found(id)).toMatchObject({ task: false, when: dated.when });

    choose("task");
    expect(type()).toBe("Task");
    expect(device.found(id)).toMatchObject({ task: true, when: dated.when });
  });

  it("goes from a page to a task and back from the title of its own page", () => {
    const id = keepItem("Rake", { task: false });
    const own = new Paper(id, id);
    device.editor.shown(own);
    device.editor.goTo({ paper: own, id, parentId: device.home, isTitle: true }, 0);
    choose("task");
    expect(type()).toBe("Task");
    expect(device.found(id)?.task).toBe(true);

    choose("page");
    expect(type()).toBe("Page");
    expect(device.found(id)?.task).toBe(false);
  });

  it("goes through every type and back to text, with the same words", () => {
    device.tap(paper, keepLine("Rake"));
    const seen = [LineKind.HEADING, "task", LineKind.BULLET, "task", LineKind.TEXT].map((each) => {
      choose(each as LineType);
      return rows()[0];
    });

    expect(seen).toEqual(["HEADING Rake", "task Rake", "BULLET Rake", "task Rake", "TEXT Rake"]);
    expect(on()).toMatchObject({ typing: true, panel: null });
  });

  it("is a link once the line holds one and nothing else, until something else is typed", () => {
    const goose = keepElsewhere("Order the goose");
    device.editor.add(paper);
    device.type("@goo");
    pickFirst();
    expect(rows()).toEqual([`TEXT ${linkTo(goose)} `]);
    expect(type()).toBe("Link");

    device.type("today");
    expect(type()).toBe("Text");
  });

  it("turns a link into the name of what it led to when text is chosen", () => {
    device.tap(paper, keepLine(linkTo(keepElsewhere("Order the goose"))));
    expect(type()).toBe("Link");
    choose(LineKind.TEXT);

    expect(rows()).toEqual(["TEXT Order the goose"]);
    expect(type()).toBe("Text");
  });
});

describe("choosing Link", () => {
  let goose = "";

  beforeEach(() => {
    goose = keepElsewhere("Order the goose");
    keepElsewhere("Order seeds for spring");
  });

  it("offers what's called as the line is, and puts the one picked in its place", () => {
    device.tap(paper, keepLine("order"));
    choose("link");
    expect(offered()).toEqual(["Order seeds for spring", "Order the goose"]);
    expect(on()).toMatchObject({ typing: true, panel: null, from: 5, to: 5 });

    device.editor.press("ArrowDown", false);
    pickFirst();
    expect(rows()).toEqual([`TEXT ${linkTo(goose)}`]);
    expect(device.editor.on.get()).toBeNull();
  });

  it("goes on narrowing as someone types, and ends once nothing is called that", () => {
    device.tap(paper, keepLine("Order"));
    choose("link");
    device.type(" the");
    expect(offered()).toEqual(["Order the goose"]);
    expect(device.editor.linking.get()?.takesLine).toBe(true);

    device.type(" x");
    expect(offered()).toBeNull();
    device.editor.type(on().id, "Order the", 9);
    expect(offered()).toBeNull();
  });

  it.each<[string, () => string, string]>([
    ["a line", () => keepLine("Lametta"), "TEXT Lametta"],
    ["a heading", () => keepLine("Lametta", LineKind.HEADING), "HEADING Lametta"],
    ["a task", () => keepItem("Lametta"), "task Lametta"],
  ])("says when nothing is called as %s is, and leaves it as it was", (_, keep, row) => {
    device.tap(paper, keep());
    choose("link");

    expect(says()).toBe("Nothing is called “Lametta”");
    expect(offered()).toBeNull();
    expect(rows()).toEqual([row]);
    expect(on()).toMatchObject({ typing: true, panel: null });
    expect(device.editor.canTakeBack.get()).toBe(false);
  });

  it.each<[string, () => string, string]>([
    ["a line", () => keepLine("Order"), "TEXT Order"],
    ["a heading", () => keepLine("Order", LineKind.HEADING), "HEADING Order"],
    ["a task", () => keepItem("Order"), "task Order"],
  ])("makes %s a link, which Undo takes back in one step", (_, keep, row) => {
    device.tap(paper, keep());
    choose("link");
    expect(rows()).toEqual(["TEXT Order"]);
    vi.advanceTimersByTime(pause);
    device.type(" the");
    device.editor.linkTo(goose);
    expect(rows()).toEqual([`TEXT ${linkTo(goose)}`]);

    device.editor.takeBack();
    expect(rows()).toEqual([row]);
    expect(says()).toBeNull();
    expect(device.editor.canTakeBack.get()).toBe(false);
  });

  it("takes it back in one step from another line too, and what was typed there stays", () => {
    device.tap(paper, keepItem("Order"));
    choose("link");
    device.editor.linkTo(goose);
    device.editor.add(paper);
    device.editor.takeBack();

    expect(rows().filter((row) => row !== "TEXT ")).toEqual(["task Order"]);
  });

  it("never offers a task itself", () => {
    device.tap(paper, keepItem("Order the goose"));
    choose("link");
    expect(offered()).toEqual(["Order the goose"]);
    device.editor.linkTo(goose);
    expect(rows()).toEqual([`TEXT ${linkTo(goose)}`]);
  });

  it("starts an @ on an empty line, whose link takes the line", () => {
    device.editor.add(paper);
    choose("link");
    expect(on().text).toBe("@");
    expect(offered()).toHaveLength(2);
    device.type("goosse");
    expect(offered()).toBeNull();
    device.editor.type(on().id, "@goose", 6);
    pickFirst();

    expect(rows()).toEqual([`TEXT ${linkTo(goose)}`]);
    expect(device.editor.on.get()).toBeNull();
    device.editor.takeBack();
    expect(rows()).toEqual([]);
    expect(says()).toBeNull();
    expect(device.editor.canTakeBack.get()).toBe(false);
  });

  it.each<[string, () => void, string[]]>([
    ["a new line", () => device.editor.add(paper), []],
    [
      "a new task",
      () => {
        device.editor.add(paper);
        device.editor.makeTask(true);
      },
      [],
    ],
    ["a task without a name", () => device.tap(paper, keepItem("")), ["task "]],
    ["a line without words", () => device.tap(paper, keepLine("")), ["TEXT "]],
  ])("does the same from the list / opens on %s", (_, start, before) => {
    start();
    device.type("/li");
    vi.advanceTimersByTime(pause);
    pickFirst();
    expect(on().text).toBe("@");
    vi.advanceTimersByTime(pause);
    device.type("goose");
    pickFirst();
    expect(rows()).toEqual([`TEXT ${linkTo(goose)}`]);

    device.editor.takeBack();
    expect(rows()).toEqual(before);
    expect(says()).toBeNull();
  });

  it("gives an empty task back when it's taken back before anything is picked", () => {
    device.tap(paper, keepItem(""));
    choose("link");
    expect(rows()).toEqual(["TEXT @"]);

    device.editor.takeBack();
    expect(offered()).toBeNull();
    device.editor.stop();
    expect(rows()).toEqual(["task "]);
  });

  it("leaves the words as text when Escape closes the list, and an @ typed later links in them", () => {
    device.tap(paper, keepLine("Order"));
    choose("link");
    expect(device.editor.press("Escape", false)).toBe(true);
    expect(offered()).toBeNull();

    device.type(" @goose");
    expect(device.editor.linking.get()).toMatchObject({ from: 6, takesLine: false });
    pickFirst();
    expect(rows()).toEqual([`TEXT Order ${linkTo(goose)} `]);
    expect(on().typing).toBe(true);
  });

  it("links only the chosen words inside their sentence", () => {
    const id = keepLine("Then order the bird");
    device.tap(paper, id);
    device.editor.choose(id, 5, 10);
    device.editor.link();
    expect(device.editor.linking.get()).toMatchObject({ from: 5, to: 10, takesLine: false });
    device.editor.linkTo(goose);

    expect(rows()).toEqual([`TEXT Then ${linkTo(goose)} the bird`]);
  });

  it("leaves what was done to something else while the list was open", () => {
    const rake = keepItem("Rake");
    device.tap(paper, keepLine("Order"));
    choose("link");
    device.editor.make(change({ case: "itemSetTitle", value: { itemId: rake, title: "Hoe" } }));
    device.editor.linkTo(goose);
    device.editor.takeBack();

    expect(rows().toSorted()).toEqual(["TEXT Order", "task Hoe"]);
  });
});
