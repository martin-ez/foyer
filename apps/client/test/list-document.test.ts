import { create, type MessageInitShape } from "@bufbuild/protobuf";
import { type Item, ItemKind, ItemSchema } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type ListLine, ListLineSchema } from "@foyer/shared/gen/foyer/lists/v1/lists_pb";
import { PageSchema } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import { StickerSchema } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import { CompletionSchema } from "@foyer/shared/gen/foyer/task/v1/task_pb";
import { describe, expect, it } from "vitest";
import {
  allDoneHeadings,
  hiddenDone,
  type ListDocument,
  listDocument,
  listedUnder,
  listRules,
  newTaskSpots,
  subtaskCounts,
  whatItemsHold,
  withHidden,
  withWaiting,
  writeList,
} from "../src/tasks/list-document";
import type { Line } from "../src/text/lines";
import {
  backspaceAtStart,
  deleteLine,
  landLines,
  moveLines,
  pressReturn,
  stepIn,
  type Typing,
  turnInto,
  typeText,
} from "../src/text/lines";

const space = "space";

function task(id: string, position: string, more: MessageInitShape<typeof ItemSchema> = {}): Item {
  return create(ItemSchema, {
    id,
    kind: ItemKind.TASK,
    spaceId: space,
    title: id,
    position,
    ...more,
  });
}

function line(id: string, markdown: string, position: string, parentId = ""): ListLine {
  return create(ListLineSchema, { id, spaceId: space, markdown, position, parentId });
}

function drawn(lines: readonly Line[]): string[] {
  const marks = { task: "[ ] ", note: "[note] ", event: "[event] " } as Record<string, string>;
  return lines.map(({ kind, depth, text }) => `${"  ".repeat(depth)}${marks[kind] ?? ""}${text}`);
}

function typingIn(document: ListDocument, lineId: string, at = 0): Typing {
  return {
    lines: document.lines,
    caret: { lineId, selection: { start: at, end: at } },
    picked: null,
  };
}

describe("a space's list as a document", () => {
  const items = [
    task("paint", "V"),
    task("brushes", "V", { parentId: "paint" }),
    task("tape", "W", { parentId: "paint" }),
    create(ItemSchema, {
      id: "plans",
      kind: ItemKind.NOTE,
      spaceId: space,
      title: "Plans",
      position: "X",
    }),
    task("seeds", "V", { parentId: "plans" }),
    task("elsewhere", "A", { spaceId: "other" }),
  ];
  const lines = [
    line("intro", "Everything for the garden", "U"),
    line("spring", "# Spring", "Ub"),
    line("note", "Under paint", "V", "paint"),
    line("later", "## Later", "Z"),
  ];

  it("lists the space's own lines among its items, each item followed by those under it", () => {
    expect(drawn(listDocument(space, items, lines).lines)).toEqual([
      "Everything for the garden",
      "Spring",
      "[ ] paint",
      "  [ ] brushes",
      "  [ ] tape",
      "[note] Plans",
      "  [ ] seeds",
      "Later",
    ]);
  });

  it("shows an item deeper than the last step at it", () => {
    const deep = [
      task("a", "V"),
      task("b", "V", { parentId: "a" }),
      task("c", "V", { parentId: "b" }),
      task("d", "V", { parentId: "c" }),
      task("e", "V", { parentId: "d" }),
    ];
    expect(drawn(listDocument(space, deep, []).lines)).toEqual([
      "[ ] a",
      "  [ ] b",
      "    [ ] c",
      "      [ ] d",
      "      [ ] e",
    ]);
  });

  it("keeps the kind of each line", () => {
    const kinds = listDocument(space, items, lines).lines.map(({ kind }) => kind);
    expect(kinds).toEqual([
      "paragraph",
      "heading1",
      "task",
      "task",
      "task",
      "note",
      "task",
      "heading2",
    ]);
  });
});

describe("writing a list", () => {
  const items = [task("paint", "V"), task("brushes", "V", { parentId: "paint" })];
  const lines = [line("intro", "Garden", "U"), line("later", "## Later", "X")];
  const document = listDocument(space, items, lines);
  const nothing = new Map<string, string>();

  it("changes nothing when nothing changed", () => {
    expect(writeList(document, document.lines, nothing)).toEqual({
      edits: [],
      waiting: [],
      losing: [],
    });
  });

  it("edits a line's text and a task's title", () => {
    const typed = document.lines.map((each) =>
      each.id === "intro"
        ? { ...each, text: "The garden" }
        : each.id === "brushes"
          ? { ...each, text: " Big brushes " }
          : each,
    );
    expect(writeList(document, typed, nothing).edits).toEqual([
      { kind: "editLine", lineId: "intro", markdown: "The garden" },
      { kind: "retitle", itemId: "brushes", title: "Big brushes" },
    ]);
  });

  it("keeps a task's title when it's typed blank", () => {
    const typed = document.lines.map((each) =>
      each.id === "paint" ? { ...each, text: " " } : each,
    );
    expect(writeList(document, typed, nothing).edits).toEqual([]);
  });

  it("adds a task after Return, between the positions around it", () => {
    const rules = listRules(document, nothing);
    const next = pressReturn(typingIn(document, "brushes", 7), rules);
    const added = next.lines.find(({ id }) => !document.stored.has(id));
    const typed = next.lines.map((each) => (each === added ? { ...each, text: "Rollers" } : each));
    expect(writeList(document, typed, nothing).edits).toEqual([
      {
        kind: "addTask",
        itemId: added?.id,
        parentId: "paint",
        position: "W",
        title: "Rollers",
      },
    ]);
  });

  it("keeps a new task waiting until something is typed in it", () => {
    const rules = listRules(document, nothing);
    const next = pressReturn(typingIn(document, "brushes", 7), rules);
    const added = next.lines.find(({ id }) => !document.stored.has(id));
    const written = writeList(document, next.lines, nothing);
    expect(written.edits).toEqual([]);
    expect(written.waiting).toEqual([{ line: added, after: "brushes" }]);
    expect(withWaiting(document.lines, written.waiting).map(({ id }) => id)).toEqual([
      "intro",
      "paint",
      "brushes",
      added?.id,
      "later",
    ]);
  });

  it("makes a task after a heading", () => {
    const rules = listRules(document, nothing);
    const next = pressReturn(typingIn(document, "later", 5), rules);
    expect(drawn(next.lines).at(-1)).toBe("[ ] ");
  });

  it("puts a task stepped in under the task above it, and a step out back at the top", () => {
    const rules = listRules(document, nothing);
    const stepped = stepIn(typingIn(document, "brushes"), rules, -1);
    expect(writeList(document, stepped.lines, nothing).edits).toEqual([
      {
        kind: "placeItem",
        itemId: "brushes",
        parentId: "",
        position: "W",
      },
    ]);
  });

  it("steps a task in only under an item, never under text", () => {
    const rules = listRules(document, nothing);
    const top = withWaiting(document.lines, [
      { line: { id: "new", kind: "task", depth: 0, text: "Hose" }, after: "intro" },
    ]);
    const typing: Typing = { ...typingIn(document, "new"), lines: top };
    expect(stepIn(typing, rules, 1)).toBe(typing);
  });

  it("turns a line of text into a task, and a plain task into text", () => {
    const rules = listRules(document, nothing);
    const toTask = turnInto(typingIn(document, "intro"), rules, "task");
    expect(writeList(document, toTask.lines, nothing).edits).toEqual([
      { kind: "lineToTask", lineId: "intro", title: "Garden" },
    ]);
    const toText = turnInto(typingIn(document, "paint"), rules, "heading2");
    expect(writeList(document, toText.lines, nothing).edits).toEqual(
      expect.arrayContaining([{ kind: "taskToLine", itemId: "paint", markdown: "## paint" }]),
    );
  });

  it("keeps a task holding more than its title a task, saying what it holds", () => {
    const rules = listRules(document, new Map([["paint", "It has a date"]]));
    const typing = typingIn(document, "paint");
    expect(turnInto(typing, rules, "paragraph")).toBe(typing);
    const paint = document.lines.find(({ id }) => id === "paint");
    expect(paint && rules.keeps?.(paint)).toBe("It has a date");
  });

  it("moves a line of text that lands under a task out to the top", () => {
    const toText = document.lines.map((each) =>
      each.id === "brushes" ? { ...each, kind: "paragraph" as const } : each,
    );
    expect(writeList(document, toText, nothing).edits).toEqual([
      { kind: "taskToLine", itemId: "brushes", markdown: "brushes" },
      {
        kind: "moveLine",
        lineId: "brushes",
        parentId: "",
        position: "W",
      },
    ]);
  });

  it("deletes what's gone, the items under others first, and names those with more than a title", () => {
    const typed = document.lines.filter(({ id }) => id === "later");
    const written = writeList(document, typed, new Map([["paint", "Something is under it"]]));
    expect(written.edits).toEqual([
      { kind: "deleteItem", itemId: "brushes" },
      { kind: "deleteItem", itemId: "paint" },
      { kind: "deleteLine", lineId: "intro" },
    ]);
    expect(written.losing.map(({ id }) => id)).toEqual(["paint"]);
  });

  it("moves the tasks under a deleted task up before deleting it", () => {
    const typed = document.lines
      .filter(({ id }) => id !== "paint")
      .map((each) => (each.id === "brushes" ? { ...each, depth: 0 } : each));
    expect(writeList(document, typed, nothing).edits).toEqual([
      {
        kind: "placeItem",
        itemId: "brushes",
        parentId: "",
        position: "W",
      },
      { kind: "deleteItem", itemId: "paint" },
    ]);
  });
});

describe("writing a list deeper than its last step", () => {
  const items = [
    task("a", "V"),
    task("b", "V", { parentId: "a" }),
    task("c", "V", { parentId: "b" }),
    task("d", "V", { parentId: "c" }),
    task("e", "V", { parentId: "d" }),
  ];
  const document = listDocument(space, items, []);
  const nothing = new Map<string, string>();

  it("keeps an item shown at the last step under its own parent", () => {
    expect(writeList(document, document.lines, nothing).edits).toEqual([]);
  });

  it("keeps an item under its parent as the parent steps out", () => {
    const rules = listRules(document, nothing);
    const stepped = stepIn(typingIn(document, "d"), rules, -1);
    expect(drawn(stepped.lines).slice(3)).toEqual(["    [ ] d", "      [ ] e"]);
    expect(writeList(document, stepped.lines, nothing).edits).toEqual([
      { kind: "placeItem", itemId: "d", parentId: "b", position: "W" },
    ]);
  });

  it("puts a new task at the last step under the item a step out", () => {
    const rules = listRules(document, nothing);
    const next = pressReturn(typingIn(document, "e", 1), rules);
    const added = next.lines.find(({ id }) => !document.stored.has(id));
    const typed = next.lines.map((each) => (each === added ? { ...each, text: "f" } : each));
    expect(writeList(document, typed, nothing).edits).toEqual([
      { kind: "addTask", itemId: added?.id, parentId: "c", position: "W", title: "f" },
    ]);
  });
});

describe("making a sublist", () => {
  const items = [
    task("bed", "V"),
    task("measure", "V", { parentId: "bed" }),
    task("sleepers", "W", { parentId: "bed" }),
    task("cages", "X"),
  ];
  const document = listDocument(space, items, []);
  const nothing = new Map<string, string>();
  const rules = listRules(document, nothing);

  it("puts a task stepped in under the task above, after the tasks already under it", () => {
    const stepped = stepIn(typingIn(document, "cages"), rules, 1);
    expect(drawn(stepped.lines)).toEqual([
      "[ ] bed",
      "  [ ] measure",
      "  [ ] sleepers",
      "  [ ] cages",
    ]);
    const [edit, ...more] = writeList(document, stepped.lines, nothing).edits;
    expect(more).toEqual([]);
    expect(edit).toMatchObject({ kind: "placeItem", itemId: "cages", parentId: "bed" });
    expect(edit?.kind === "placeItem" && edit.position > "W").toBe(true);
  });

  it("gives a subtask at the same depth on Return, steps an empty one out, then makes it text", () => {
    const made = pressReturn(typingIn(document, "sleepers", "sleepers".length), rules);
    expect(drawn(made.lines).slice(3, 4)).toEqual(["  [ ] "]);
    const out = pressReturn(made, rules);
    expect(drawn(out.lines).slice(3, 4)).toEqual(["[ ] "]);
    const text = pressReturn(out, rules);
    expect(text.lines[3]).toMatchObject({ kind: "paragraph", depth: 0, text: "" });
  });

  it("steps a task in no further than the last step", () => {
    const deep = listDocument(
      space,
      [
        task("a", "V"),
        task("b", "V", { parentId: "a" }),
        task("c", "V", { parentId: "b" }),
        task("d", "V", { parentId: "c" }),
        task("e", "W", { parentId: "c" }),
      ],
      [],
    );
    const typing = typingIn(deep, "e");
    expect(stepIn(typing, listRules(deep, nothing), 1)).toBe(typing);
  });
});

describe("writing under a task", () => {
  const items = [
    task("bed", "V"),
    task("measure", "V", { parentId: "bed" }),
    task("sleepers", "X", { parentId: "bed" }),
    task("shed", "W"),
    task("cages", "X"),
  ];
  const lines = [
    line("fence", "Against the fence", "U", "bed"),
    line("high", "Two sleepers high", "W", "bed"),
    line("materials", "### Materials", "Y", "bed"),
    line("screws", "- Screws", "Z", "bed"),
    line("roof", "The roof leaks", "V", "shed"),
  ];
  const document = listDocument(space, items, lines);
  const nothing = new Map<string, string>();
  const rules = listRules(document, nothing);
  const added = (typed: Typing, title: string) => {
    const fresh = typed.lines.find(({ id }) => !document.stored.has(id));
    const named = typed.lines.map((each) => (each === fresh ? { ...each, text: title } : each));
    return writeList(document, named, nothing).edits;
  };

  it("shows a task's items under it, never the lines of its document", () => {
    expect(drawn(document.lines)).toEqual([
      "[ ] bed",
      "  [ ] measure",
      "  [ ] sleepers",
      "[ ] shed",
      "[ ] cages",
    ]);
    expect(document.inside.get("bed")?.map(({ id }) => id)).toEqual([
      "fence",
      "high",
      "materials",
      "screws",
    ]);
  });

  it("puts a subtask made after another right after it in the document, ahead of the text after it", () => {
    const [after] = added(pressReturn(typingIn(document, "measure", 7), rules), "Paint");
    expect(after).toMatchObject({ kind: "addTask", parentId: "bed", title: "Paint" });
    const position = after?.kind === "addTask" ? after.position : "";
    expect(position > "V" && position < "W").toBe(true);
    const [last] = added(pressReturn(typingIn(document, "sleepers", 8), rules), "Varnish");
    const end = last?.kind === "addTask" ? last.position : "";
    expect(end > "X" && end < "Y").toBe(true);
  });

  it("puts the first subtask of a task with only text at the end of its document", () => {
    const stepped = stepIn(typingIn(document, "cages"), rules, 1);
    const [edit, ...more] = writeList(document, stepped.lines, nothing).edits;
    expect(more).toEqual([]);
    expect(edit).toMatchObject({ kind: "placeItem", itemId: "cages", parentId: "shed" });
    expect(edit?.kind === "placeItem" && edit.position > "V").toBe(true);
  });

  it("keeps a line under a task a task, typed as it is", () => {
    const typing = typingIn(document, "measure");
    expect(turnInto(typing, rules, "paragraph")).toBe(typing);
    expect(turnInto(typing, rules, "heading1")).toBe(typing);
    const made = pressReturn(typingIn(document, "measure", 7), rules);
    for (const start of ["# ", "- ", "1. "]) {
      const typed = typeText(made, rules, start);
      expect(drawn(typed.lines).slice(1, 3)).toEqual(["  [ ] measure", `  [ ] ${start}`]);
    }
    const top = typingIn(document, "cages");
    expect(drawn(typeText(top, rules, "# cages").lines).at(-1)).toBe("cages");
  });

  it("keeps lines pasted under a task tasks, their Markdown as typed", () => {
    const made = pressReturn(typingIn(document, "measure", 7), rules);
    const pasted = typeText(made, rules, "Prime the wood\n# Sand it\n- Paint it");
    expect(drawn(pasted.lines).slice(1, 5)).toEqual([
      "  [ ] measure",
      "  [ ] Prime the wood",
      "  [ ] # Sand it",
      "  [ ] - Paint it",
    ]);
  });

  it("takes an empty line under a task away with ⌫, the caret at the end of the line above", () => {
    const made = pressReturn(typingIn(document, "measure", 7), rules);
    const back = backspaceAtStart(made, rules);
    expect(drawn(back.lines)).toEqual(drawn(document.lines));
    expect(back.caret).toEqual({ lineId: "measure", selection: { start: 7, end: 7 } });
    const named = typingIn(document, "sleepers");
    expect(backspaceAtStart(named, rules)).toBe(named);
  });

  it("finds the item a line is listed under, and the item listed above it under the same one", () => {
    const deeper = listDocument(space, [...items, task("tape", "V", { parentId: "measure" })], []);
    expect(listedUnder(deeper.lines, "sleepers")).toEqual({ parentId: "bed", after: "measure" });
    expect(listedUnder(deeper.lines, "measure")).toEqual({ parentId: "bed", after: null });
    expect(listedUnder(deeper.lines, "tape")).toEqual({ parentId: "measure", after: null });
    expect(listedUnder(deeper.lines, "bed")).toBeNull();
  });

  it("moves a subtask dragged first right before the item below it, leaving the text in place", () => {
    const landed = landLines(document.lines, rules, "sleepers", 1, 1);
    const edits = landed ? writeList(document, landed, nothing).edits : [];
    expect(edits).toEqual([expect.objectContaining({ kind: "placeItem", itemId: "sleepers" })]);
    const [edit] = edits;
    const position = edit?.kind === "placeItem" ? edit.position : "";
    expect(position > "U" && position < "V").toBe(true);
  });
});

describe("counting subtasks", () => {
  const items = [
    task("bed", "V"),
    task("measure", "V", { parentId: "bed" }),
    task("tape", "V", { parentId: "measure" }),
    task("sleepers", "W", { parentId: "bed" }),
    create(ItemSchema, {
      id: "plans",
      kind: ItemKind.NOTE,
      spaceId: space,
      position: "X",
      parentId: "bed",
    }),
    task("cages", "Y"),
  ];
  const document = listDocument(space, items, [line("why", "Before spring", "Z", "bed")]);

  it("counts the tasks right under each item, and those done, leaving out notes and lines", () => {
    const counts = subtaskCounts(document, (itemId) => itemId === "measure");
    expect(Object.fromEntries(counts)).toEqual({
      bed: { done: 1, all: 2 },
      measure: { done: 0, all: 1 },
    });
  });
});

describe("what items hold", () => {
  const items = [
    task("plain", "V"),
    task("dated", "V", { date: "2026-12-18" }),
    task("described", "V", { description: "Blue" }),
    task("ticked", "V"),
    task("stuck", "V"),
    task("paged", "V"),
    task("parent", "V"),
    task("child", "V", { parentId: "parent" }),
    task("lined", "V"),
    create(ItemSchema, { id: "note", kind: ItemKind.NOTE, spaceId: space, position: "V" }),
    create(ItemSchema, { id: "event", kind: ItemKind.EVENT, spaceId: space, position: "V" }),
  ];
  const holding = whatItemsHold({
    items: new Map(items.map((item) => [item.id, item])),
    completions: new Map([["t", create(CompletionSchema, { id: "t", itemId: "ticked" })]]),
    stickers: new Map([["s", create(StickerSchema, { id: "s", itemId: "stuck" })]]),
    pages: new Map([
      ["p", create(PageSchema, { id: "p", itemId: "paged" })],
      ["q", create(PageSchema, { id: "q", itemId: "" })],
    ]),
    listLines: new Map([["l", line("l", "Under it", "V", "lined")]]),
  });

  it("says what each item holds beyond its title", () => {
    expect(Object.fromEntries(holding)).toEqual({
      dated: "It has a date",
      described: "It has a description",
      ticked: "It has been ticked",
      stuck: "It's a sticker on a page",
      paged: "It has a page",
      parent: "Something is under it",
      lined: "Something is under it",
      note: "It's a note",
      event: "It's an event",
    });
  });
});

describe("where a list offers a new task", () => {
  const lines = (...kinds: Line["kind"][]): Line[] =>
    kinds.map((kind, index) => ({ id: `l${index}`, kind, depth: 0, text: "" }));

  it("offers one at the foot of each section a heading of its size or bigger ends, and at the end", () => {
    expect(
      newTaskSpots(
        lines("paragraph", "heading1", "task", "note", "heading1", "task", "heading3", "task"),
      ),
    ).toEqual(["l3", "l7"]);
  });

  it("offers none under a heading with nothing under it", () => {
    expect(newTaskSpots(lines("heading2", "heading2", "task"))).toEqual(["l2"]);
    expect(newTaskSpots(lines("heading1"))).toEqual([]);
  });
});

describe("a list hiding its done tasks", () => {
  const items = [
    task("paint", "V"),
    task("brushes", "V", { parentId: "paint" }),
    task("tape", "W", { parentId: "paint" }),
    task("rollers", "X", { parentId: "paint" }),
    task("shed", "W"),
    task("roof", "V", { parentId: "shed" }),
    task("fence", "X"),
    create(ItemSchema, { id: "plans", kind: ItemKind.NOTE, spaceId: space, position: "Y" }),
    task("seeds", "V", { parentId: "plans" }),
  ];
  const lines = [line("spring", "# Spring", "U"), line("autumn", "# Autumn", "Xa")];
  const document = listDocument(space, items, lines);
  const nothing = new Map<string, string>();
  const shownOf = (hidden: ReadonlySet<string>) =>
    document.lines.filter(({ id }) => !hidden.has(id));

  it("hides done tasks, and a done task's item only once everything under it hides", () => {
    const done = new Set(["tape", "shed", "roof", "fence", "plans", "paint"]);
    expect([...hiddenDone(document, done)].sort()).toEqual(["fence", "roof", "shed", "tape"]);
  });

  it("never hides a task still to do, a note or a line of text", () => {
    expect(hiddenDone(document, new Set(["plans", "spring", "seeds"]))).toEqual(new Set(["seeds"]));
    expect(hiddenDone(document, new Set())).toEqual(new Set());
  });

  it("changes nothing when what's shown is written as it is", () => {
    const hidden = new Set(["tape", "fence"]);
    const typed = withHidden(document, shownOf(hidden), hidden);
    expect(typed).toEqual(document.lines);
    expect(writeList(document, typed, nothing).edits).toEqual([]);
  });

  it("writes only what was typed around hidden tasks", () => {
    const hidden = new Set(["tape", "fence"]);
    const typed = shownOf(hidden).map((each) =>
      each.id === "rollers" ? { ...each, text: "Rollers" } : each,
    );
    expect(writeList(document, withHidden(document, typed, hidden), nothing).edits).toEqual([
      { kind: "retitle", itemId: "rollers", title: "Rollers" },
    ]);
  });

  it("steps a task in under the line shown above it, not under a hidden task", () => {
    const hidden = new Set(["tape"]);
    const shown = shownOf(hidden);
    const typing: Typing = { ...typingIn(document, "rollers"), lines: shown };
    const stepped = stepIn(typing, listRules(document, nothing), 1);
    const written = writeList(document, withHidden(document, stepped.lines, hidden), nothing);
    expect(written.edits).toEqual([
      expect.objectContaining({ kind: "placeItem", itemId: "rollers", parentId: "brushes" }),
    ]);
  });

  it("keeps a hidden task under its item as the item moves and steps", () => {
    const hidden = new Set(["roof"]);
    const typing: Typing = { ...typingIn(document, "shed"), lines: shownOf(hidden) };
    const moved = moveLines(typing, -1);
    const typed = withHidden(document, moved.lines, hidden);
    expect(drawn(typed).slice(1, 3)).toEqual(["[ ] shed", "  [ ] roof"]);
    const edits = writeList(document, typed, nothing).edits;
    expect(edits.map(({ kind }) => kind)).toEqual(["placeItem"]);
    expect(edits[0]).toEqual(expect.objectContaining({ itemId: "shed", parentId: "" }));
  });

  it("deletes a hidden task with its item, and keeps one whose neighbours are deleted", () => {
    const hidden = new Set(["roof", "tape"]);
    const rules = listRules(document, nothing);
    const shown: Typing = { ...typingIn(document, "shed"), lines: shownOf(hidden) };
    const withoutShed = deleteLine(shown, rules, "shed");
    const withoutBrushes = deleteLine(withoutShed, rules, "brushes");
    const written = writeList(
      document,
      withHidden(document, withoutBrushes.lines, hidden),
      nothing,
    );
    expect(written.edits).toEqual([
      { kind: "deleteItem", itemId: "brushes" },
      { kind: "deleteItem", itemId: "roof" },
      { kind: "deleteItem", itemId: "shed" },
    ]);
  });

  it("says a heading is all done while every task in its section is hidden", () => {
    const spring = ["paint", "brushes", "tape", "rollers", "shed", "roof", "fence"];
    expect(allDoneHeadings(document.lines, new Set(["seeds"]))).toEqual(new Set(["autumn"]));
    expect(allDoneHeadings(document.lines, new Set(spring))).toEqual(new Set(["spring"]));
    expect(allDoneHeadings(document.lines, new Set(["fence"]))).toEqual(new Set());
  });
});
