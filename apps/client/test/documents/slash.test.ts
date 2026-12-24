import { change, newId, type WhenValue } from "@foyer/shared/documents";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Paper } from "../../src/documents/writing/paper";
import { slashChoices, slashWord } from "../../src/documents/writing/slash";
import { PretendDevice, today } from "./pretend-device";

describe("slashWord", () => {
  it.each([
    ["/", ""],
    ["/small h", "small h"],
    ["/Task", "Task"],
  ])("is what's typed after a slash that starts the line: %j", (text, word) => {
    expect(slashWord(text)).toBe(word);
  });

  it.each(["", "and/or", "/ 24 of them", "/home/user", "/a word that goes on and on"])(
    "is nothing in %j",
    (text) => {
      expect(slashWord(text)).toBeNull();
    },
  );
});

describe("slashChoices", () => {
  const names = (typed: string, isTask = false) =>
    slashChoices(typed, isTask).map(({ name }) => name);

  it("offers everything the line isn't yet", () => {
    const others = ["Picture", "Heading", "Small heading", "Bullets", "Numbers", "Link"];
    expect(names("")).toEqual(["Task", ...others]);
    expect(names("", true)).toEqual(["Text", ...others]);
  });

  it("offers only kinds of words where only words go", () => {
    const kinds = slashChoices("", false, true).map(({ name }) => name);
    expect(kinds).toEqual(["Heading", "Small heading", "Bullets", "Numbers", "Link"]);
  });

  it("narrows to those with a word that starts with what's typed", () => {
    expect(names("hea")).toEqual(["Heading", "Small heading"]);
    expect(names("ding")).toEqual([]);
  });
});

describe("the list a / opens", () => {
  let device: PretendDevice;
  let paper: Paper;

  beforeEach(async () => {
    device = await new PretendDevice("/new").open();
    device.places.goTo([{ id: "inbox", way: "place" }]);
    paper = new Paper(device.inbox, "inbox");
    device.editor.shown(paper);
  });
  afterEach(() => device.close());

  const offered = () => device.editor.slash.get()?.choices.map(({ name }) => name) ?? null;
  const insteadOfTask = [
    "Text",
    "Picture",
    "Heading",
    "Small heading",
    "Bullets",
    "Numbers",
    "Link",
  ];
  const rows = () =>
    device.view
      .rowsIn(device.inbox)
      .map((row) => (row.is === "item" ? `task ${row.item.title}` : row.line.text));

  function keepTask(title: string, more: { when?: WhenValue; icon?: string } = {}): string {
    const itemId = newId();
    const value = { itemId, parentId: device.inbox, position: "a5", title, task: true, ...more };
    device.make(change({ case: "itemCreate", value }));
    return itemId;
  }

  function choose(name: string) {
    const choice = device.editor.slash.get()?.choices.find((each) => each.name === name);
    if (choice) device.editor.take(choice);
  }

  it("offers a new task everything else, in an empty Inbox and after a task", () => {
    device.editor.add(paper);
    device.type("/");
    expect(offered()).toEqual(insteadOfTask);

    device.editor.takeBack();
    device.type("Rake");
    device.editor.press("Enter", false);
    device.type("/");
    expect(offered()).toEqual(insteadOfTask);
  });

  it("offers it to the task without a name that adding something goes to", () => {
    keepTask("");
    device.editor.add(paper);
    device.type("/");

    expect(offered()).toEqual(insteadOfTask);
  });

  it("offers it to a task whose name was erased", () => {
    device.tap(paper, keepTask("Rake"));
    const { id = "" } = device.editor.on.get() ?? {};
    device.editor.type(id, "", 0);
    device.type("/hea");

    expect(offered()).toEqual(["Heading", "Small heading"]);
  });

  it("turns a task that was there already into what's chosen, and typing goes on in it", () => {
    keepTask("");
    device.editor.add(paper);
    device.type("/");
    choose("Heading");
    device.type("Garden");
    device.editor.stop();

    const [row, ...others] = device.view.rowsIn(device.inbox);
    expect(row?.is === "line" && row.line).toMatchObject({
      kind: LineKind.HEADING,
      text: "Garden",
    });
    expect(others).toEqual([]);
  });

  it("has pictures go in the place of a task that was there already", () => {
    keepTask("");
    device.editor.add(paper);
    device.type("/");
    choose("Picture");

    const [row] = device.view.rowsIn(device.inbox);
    expect(rows()).toEqual([""]);
    expect(device.editor.spot()).toMatchObject({ parentId: device.inbox, rowId: row?.id });
  });

  it("gives the task back when what was chosen is taken back", () => {
    device.tap(paper, keepTask("Rake"));
    const { id = "" } = device.editor.on.get() ?? {};
    device.editor.type(id, "", 0);
    device.type("/");
    choose("Bullets");
    expect(rows()).toEqual([""]);

    device.editor.takeBack();
    device.editor.takeBack();
    device.editor.stop();
    expect(rows()).toEqual(["task Rake"]);
  });

  it.each([
    ["a date", { when: { starts: today, ends: "", timeZone: "" } }],
    ["an icon", { icon: "cake" }],
  ])("doesn't open in a task with %s, which can't become a line", (_, more) => {
    keepTask("", more);
    device.editor.add(paper);
    device.type("/");

    expect(offered()).toBeNull();
  });

  it("doesn't open in a task with something inside", () => {
    const parentId = keepTask("");
    const value = { lineId: newId(), parentId, position: "a5", text: "Behind the shed" };
    device.make(change({ case: "lineCreate", value: { ...value, kind: LineKind.TEXT } }));
    device.editor.add(paper);
    device.type("/");

    expect(offered()).toBeNull();
  });
});
