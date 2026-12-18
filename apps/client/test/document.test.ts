import { create } from "@bufbuild/protobuf";
import { type Item, ItemKind, ItemSchema } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type ListLine, ListLineSchema } from "@foyer/shared/gen/foyer/lists/v1/lists_pb";
import { describe, expect, it } from "vitest";
import {
  type DocumentChange,
  type DocumentItems,
  descriptionLineId,
  documentChanges,
  documentEntries,
  documentLines,
  documentRules,
  holdingAnything,
  holdsDocument,
  wordsAsLines,
} from "../src/tasks/document";
import type { Line } from "../src/text/lines";

const spaceId = "019a8f4e-5c00-7000-8000-000000000001";
const party = item({ id: "019a8f4e-5c00-7000-8000-0000000000a1", title: "Plan the party" });
const dinner = item({
  id: "019a8f4e-5c00-7000-8000-0000000000a2",
  kind: ItemKind.EVENT,
  title: "Dinner",
  description: "At the bistro",
});

function item(
  fields: Omit<Partial<Item>, "$typeName" | "$unknown"> & { id: string; title: string },
): Item {
  return create(ItemSchema, { kind: ItemKind.TASK, spaceId, ...fields });
}

function line(id: string, parentId: string, position: string, markdown: string): ListLine {
  return create(ListLineSchema, { id, spaceId, parentId, position, markdown });
}

function under(
  parentId: string,
  id: string,
  position: string,
  title: string,
  kind = ItemKind.TASK,
) {
  return item({ id, parentId, position, title, kind });
}

const keepsNone: DocumentItems = { keeps: () => false };

describe("documentEntries", () => {
  it("puts the lines and items under an item in their order, leaving out what's elsewhere", () => {
    const lines = [
      line("l2", party.id, "V", "Snacks"),
      line("l1", party.id, "D", "Who comes"),
      line("other", dinner.id, "A", "Elsewhere"),
    ];
    const items = [under(party.id, "t1", "M", "Invite Sam"), party, dinner];

    const entries = documentEntries(party.id, lines, items);

    expect(entries.map((entry) => (entry.kind === "line" ? entry.line.id : entry.item.id))).toEqual(
      ["l1", "t1", "l2"],
    );
  });
});

describe("documentLines", () => {
  it("shows lines as typed lines, and a task, an event and a note as their own kinds of line", () => {
    const entries = documentEntries(
      party.id,
      [line("l1", party.id, "D", "## Who comes"), line("l2", party.id, "X", "- Sam")],
      [
        under(party.id, "t1", "M", "Invite Sam"),
        under(party.id, "e1", "P", "Dinner", ItemKind.EVENT),
        under(party.id, "n1", "T", "Recipes", ItemKind.NOTE),
      ],
    );

    expect(documentLines(party, entries)).toEqual([
      { id: "l1", kind: "heading2", depth: 0, text: "Who comes" },
      { id: "t1", kind: "task", depth: 0, text: "Invite Sam" },
      { id: "e1", kind: "event", depth: 0, text: "Dinner" },
      { id: "n1", kind: "note", depth: 0, text: "Recipes" },
      { id: "l2", kind: "bulleted", depth: 0, text: "Sam" },
    ]);
  });

  it("shows a note under it with no title by the name the notebook gives it", () => {
    const entries = documentEntries(party.id, [], [under(party.id, "n1", "M", "", ItemKind.NOTE)]);

    expect(documentLines(party, entries)).toEqual([
      { id: "n1", kind: "note", depth: 0, text: "Note" },
    ]);
  });

  it("starts an event's document with its description", () => {
    const entries = documentEntries(dinner.id, [line("l1", dinner.id, "M", "Bring wine")], []);

    expect(documentLines(dinner, entries)).toEqual([
      { id: descriptionLineId(dinner.id), kind: "paragraph", depth: 0, text: "At the bistro" },
      { id: "l1", kind: "paragraph", depth: 0, text: "Bring wine" },
    ]);
  });

  it("shows task lines waiting to be named after the line they follow, or in place of a stored line", () => {
    const entries = documentEntries(
      party.id,
      [line("l1", party.id, "D", "Who comes"), line("l2", party.id, "M", "Snacks")],
      [],
    );
    const waiting = [
      { line: { id: "w1", kind: "task" as const, depth: 0, text: "" }, after: "l1" },
      { line: { id: "w2", kind: "task" as const, depth: 0, text: "" }, after: null },
      { line: { id: "l2", kind: "task" as const, depth: 0, text: "" }, after: "w1" },
    ];

    expect(documentLines(party, entries, waiting).map(({ id, kind }) => [id, kind])).toEqual([
      ["w2", "task"],
      ["l1", "paragraph"],
      ["w1", "task"],
      ["l2", "task"],
    ]);
  });
});

describe("documentRules", () => {
  const rules = documentRules(dinner, new Map([["e1", "Lunch"]]));
  const fits = (fields: Partial<Line>) =>
    rules.fits({ id: "x", kind: "paragraph", depth: 0, text: "", ...fields });

  it("takes text, headings, tasks and lists, and only lists step in", () => {
    expect(rules.kinds).toEqual([
      "paragraph",
      "heading1",
      "heading2",
      "heading3",
      "task",
      "bulleted",
      "numbered",
    ]);
    expect(rules.deepest("bulleted")).toBeGreaterThan(0);
    expect(rules.deepest("task")).toBe(0);
    expect(rules.deepest("paragraph")).toBe(0);
  });

  it("makes a task after a task or a heading, and the same kind after any other line", () => {
    expect(rules.after("task")).toBe("task");
    expect(rules.after("heading2")).toBe("task");
    expect(rules.after("bulleted")).toBe("bulleted");
    expect(rules.after("paragraph")).toBe("paragraph");
  });

  it("keeps an event's or a note's title as it is, and a task's within a title's limit", () => {
    expect(fits({ id: "e1", text: "Lunch" })).toBe(true);
    expect(fits({ id: "e1", text: "Lunch!" })).toBe(false);
    expect(fits({ kind: "task", text: "" })).toBe(true);
    expect(fits({ kind: "task", text: "Book it" })).toBe(true);
    expect(fits({ kind: "task", text: "x".repeat(10_000) })).toBe(false);
    expect(fits({ id: descriptionLineId(dinner.id), text: "Anything at all" })).toBe(true);
  });
});

describe("documentChanges", () => {
  const stored = () =>
    documentEntries(
      party.id,
      [line("l1", party.id, "D", "Who comes"), line("l2", party.id, "V", "Snacks")],
      [under(party.id, "t1", "M", "Invite Sam")],
    );
  const changesFor = (written: Line[], items = keepsNone, parent = party, entries = stored()) =>
    documentChanges(parent, entries, written, items);
  const as = (id: string, kind: Line["kind"], text: string): Line => ({ id, kind, depth: 0, text });

  it("changes nothing when the lines are as stored", () => {
    const { changes, waiting } = changesFor(documentLines(party, stored()));

    expect(changes).toEqual([]);
    expect(waiting).toEqual([]);
  });

  it("edits a line, retitles a task and adds what's new between them", () => {
    const { changes } = changesFor([
      as("l1", "heading3", "Who comes"),
      as("new", "paragraph", "Ask about the date"),
      as("t1", "task", "Invite Sam and Ana"),
      as("t2", "task", "Bake a cake"),
      as("l2", "paragraph", "Snacks"),
    ]);

    expect(changes).toEqual<DocumentChange[]>([
      { kind: "editLine", lineId: "l1", markdown: "### Who comes" },
      { kind: "retitle", itemId: "t1", title: "Invite Sam and Ana" },
      {
        kind: "addLine",
        lineId: "new",
        position: expect.any(String),
        markdown: "Ask about the date",
      },
      { kind: "addTask", itemId: "t2", position: expect.any(String), title: "Bake a cake" },
    ]);
    const positions = changes.flatMap((change) => ("position" in change ? [change.position] : []));
    const [newAt = "", taskAt = ""] = positions;
    expect("D" < newAt && newAt < "M").toBe(true);
    expect("M" < taskAt && taskAt < "V").toBe(true);
  });

  it("turns a line into a task and a task into a line, keeping their places", () => {
    const { changes } = changesFor([
      as("l1", "task", "Who comes"),
      as("t1", "paragraph", "Invite Sam"),
      as("l2", "paragraph", "Snacks"),
    ]);

    expect(changes).toEqual<DocumentChange[]>([
      { kind: "lineToTask", lineId: "l1", title: "Who comes" },
      { kind: "taskToLine", itemId: "t1", markdown: "Invite Sam" },
    ]);
  });

  it("deletes lines and tasks no longer written, and moves those out of their order", () => {
    const { changes } = changesFor([
      as("l2", "paragraph", "Snacks"),
      as("l1", "paragraph", "Who comes"),
    ]);

    expect(changes).toEqual<DocumentChange[]>([
      { kind: "deleteTask", itemId: "t1" },
      { kind: "moveLine", lineId: "l2", position: expect.any(String) },
    ]);
    const moved = changes.find((change) => change.kind === "moveLine");
    expect(moved && "position" in moved && moved.position < "D").toBe(true);
  });

  it("keeps a task with anything to lose rather than deleting it or turning it into a line", () => {
    const keeps = { keeps: (itemId: string) => itemId === "t1" };

    expect(
      changesFor([as("l1", "paragraph", "Who comes"), as("l2", "paragraph", "Snacks")], keeps),
    ).toEqual({ changes: [], waiting: [] });
    expect(
      changesFor(
        [
          as("l1", "paragraph", "Who comes"),
          as("t1", "paragraph", "Invite Sam"),
          as("l2", "paragraph", "Snacks"),
        ],
        keeps,
      ).changes,
    ).toEqual([]);
  });

  it("keeps the events and notes under it as they are", () => {
    const entries = documentEntries(
      party.id,
      [],
      [
        under(party.id, "e1", "M", "Dinner", ItemKind.EVENT),
        under(party.id, "n1", "P", "Recipes", ItemKind.NOTE),
      ],
    );

    expect(changesFor([as("e1", "heading1", "Dinner")], keepsNone, party, entries).changes).toEqual(
      [],
    );
  });

  it("holds back a task line with no title, saying where it waits, and empties a line turned into one", () => {
    const { changes, waiting } = changesFor([
      as("l1", "task", ""),
      as("t1", "task", "Invite Sam"),
      as("w1", "task", "  "),
      as("l2", "paragraph", "Snacks"),
    ]);

    expect(changes).toEqual([{ kind: "editLine", lineId: "l1", markdown: "" }]);
    expect(waiting).toEqual([
      { line: as("l1", "task", ""), after: null },
      { line: as("w1", "task", "  "), after: "t1" },
    ]);
  });

  it("changes an event's description and waits after it for an event's first task line", () => {
    const entries = documentEntries(dinner.id, [], []);
    const description = descriptionLineId(dinner.id);

    const { changes, waiting } = changesFor(
      [as(description, "paragraph", "At the bistro, at eight"), as("w1", "task", "")],
      keepsNone,
      dinner,
      entries,
    );

    expect(changes).toEqual([{ kind: "describe", description: "At the bistro, at eight" }]);
    expect(waiting).toEqual([{ line: as("w1", "task", ""), after: description }]);
  });
});

describe("holdsDocument", () => {
  const note = item({ id: "019a8f4e-5c00-7000-8000-0000000000a3", kind: ItemKind.NOTE, title: "" });
  const state = { items: new Map([party, dinner, note].map((each) => [each.id, each])) };

  it("says a task's or an event's layer holds its document", () => {
    expect(holdsDocument({ kind: "item", itemId: party.id }, state)).toBe(true);
    expect(holdsDocument({ kind: "item", itemId: dinner.id }, state)).toBe(true);
  });

  it("says a layer of a notebook, a note or an item turned into a note holds no document", () => {
    expect(holdsDocument({ kind: "item", itemId: note.id }, state)).toBe(false);
    expect(holdsDocument({ kind: "notebook", spaceId, noteId: note.id }, state)).toBe(false);
    expect(holdsDocument({ kind: "note", spaceId, noteId: note.id }, state)).toBe(false);
  });
});

describe("holdingAnything", () => {
  it("names the items with a line or an item under them, and no other", () => {
    const empty = item({ id: "019a8f4e-5c00-7000-8000-0000000000a4", title: "Water the plants" });
    const lines = [line("019a8f4e-5c00-7000-8000-0000000000b1", party.id, "V", "Bring candles")];
    const items = [
      party,
      dinner,
      empty,
      under(dinner.id, "019a8f4e-5c00-7000-8000-0000000000a5", "V", "Book"),
    ];
    expect(holdingAnything(lines, items)).toEqual(new Set([party.id, dinner.id]));
    expect(holdingAnything([], [party, empty])).toEqual(new Set());
  });
});

describe("wordsAsLines", () => {
  it("makes a paragraph of each line of the words that isn't blank, trimmed, in their order", () => {
    const lines = wordsAsLines(" Fibre \r\n\n   \nSwitch in *March*\n");

    expect(lines.map(({ markdown }) => markdown)).toEqual(["Fibre", "Switch in \\*March\\*"]);
    const positions = lines.map(({ position }) => position);
    expect([...positions].sort()).toEqual(positions);
    expect(new Set(positions).size).toBe(2);
    expect(new Set(lines.map(({ lineId }) => lineId)).size).toBe(2);
  });

  it("makes none of words that are all blank", () => {
    expect(wordsAsLines(" \n\n")).toEqual([]);
  });
});
