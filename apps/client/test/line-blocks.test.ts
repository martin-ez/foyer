import { describe, expect, it } from "vitest";
import {
  blockChanges,
  blockKindOf,
  lineOf,
  markdownOf,
  notebookLineRules,
  pageLineRules,
} from "../src/text/line-blocks";
import { type Line, pressReturn, type Typing, typeText } from "../src/text/lines";

const line = (id: string, text: string, kind: Line["kind"] = "paragraph", depth = 0): Line => ({
  id,
  kind,
  depth,
  text,
});

describe("blockKindOf", () => {
  it("keeps a typed kind, and stores a task's, a budget item's, a note's or an event's line as a paragraph", () => {
    expect(blockKindOf("heading2")).toBe("heading2");
    expect(blockKindOf("bulleted")).toBe("bulleted");
    for (const kind of ["task", "budget", "note", "event"] as const) {
      expect(blockKindOf(kind)).toBe("paragraph");
    }
  });
});

describe("lineOf and markdownOf", () => {
  it("read a block's Markdown as a line and write it back", () => {
    const block = { id: "a", markdown: "    1. Sow **inside** in *Feb*" };
    expect(lineOf(block)).toEqual(line("a", "Sow **inside** in *Feb*", "numbered", 2));
    expect(markdownOf(lineOf(block))).toBe(block.markdown);
    expect(markdownOf(line("b", "# not a heading"))).toBe("\\# not a heading");
  });

  it("write a task, a note or an event as text, which a page's blocks can't hold", () => {
    expect(markdownOf(line("a", "Buy compost", "task", 1))).toBe("Buy compost");
    expect(markdownOf(line("b", "Garden plans", "note", 1))).toBe("Garden plans");
    expect(markdownOf(line("c", "Plant sale", "event"))).toBe("Plant sale");
  });
});

describe("pageLineRules", () => {
  it("steps only list items in, and makes text after a heading", () => {
    expect(pageLineRules.kinds).not.toContain("task");
    expect(pageLineRules.deepest("bulleted")).toBe(5);
    expect(pageLineRules.deepest("paragraph")).toBe(0);
    expect(pageLineRules.after("heading2")).toBe("paragraph");
    expect(pageLineRules.after("numbered")).toBe("numbered");
  });

  it("refuses a line too long for a block", () => {
    expect(pageLineRules.fits(line("a", "x".repeat(10_000)))).toBe(true);
    expect(pageLineRules.fits(line("a", "x".repeat(10_001)))).toBe(false);
  });
});

describe("notebookLineRules", () => {
  const typingIn = (lines: Line[], start: number): Typing => ({
    lines,
    caret: { lineId: "a", selection: { start, end: start } },
    picked: null,
  });

  it("turns a line started as a task into one, which a page's lines leave as text", () => {
    const typing = typingIn([line("a", "[ ]")], 3);
    expect(typeText(typing, notebookLineRules, "[ ] ").lines[0]).toMatchObject({ kind: "task" });
    expect(typeText(typing, pageLineRules, "[ ] ").lines[0]).toMatchObject({ kind: "paragraph" });
  });

  it("makes text after a task, as after a heading, and keeps a list going", () => {
    const after = (kind: Line["kind"]) =>
      pressReturn(typingIn([line("a", "Sow", kind)], 3), notebookLineRules).lines[1]?.kind;
    expect(after("task")).toBe("paragraph");
    expect(after("heading1")).toBe("paragraph");
    expect(after("bulleted")).toBe("bulleted");
  });
});

describe("blockChanges", () => {
  const blocks = [
    { id: "a", order: "4", markdown: "Pots" },
    { id: "b", order: "8", markdown: "Seeds" },
    { id: "c", order: "C", markdown: "Soil" },
  ];

  it("changes nothing for the lines as they're stored", () => {
    expect(blockChanges(blocks, blocks.map(lineOf))).toEqual([]);
  });

  it("edits lines whose Markdown changed", () => {
    const lines = [line("a", "Pots"), line("b", "Seeds", "bulleted"), line("c", "Soil")];
    expect(blockChanges(blocks, lines)).toEqual([
      { kind: "edit", blockId: "b", markdown: "- Seeds" },
    ]);
  });

  it("makes new lines between their neighbours' orders, and deletes lines gone", () => {
    const lines = [line("a", "Pots"), line("n", "New"), line("c", "Soil")];
    const changes = blockChanges(blocks, lines);
    expect(changes).toContainEqual({ kind: "delete", blockId: "b" });
    const made = changes.find((change) => change.kind === "create");
    expect(made).toMatchObject({ blockId: "n", markdown: "New" });
    expect(made?.kind === "create" && made.order > "4" && made.order < "C").toBe(true);
  });

  it("gives new orders only to the lines that moved", () => {
    const lines = [line("c", "Soil"), line("a", "Pots"), line("b", "Seeds")];
    const changes = blockChanges(blocks, lines);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ kind: "move", blockId: "c" });
    const order = changes[0]?.kind === "move" ? changes[0].order : "";
    expect(order < "4").toBe(true);
  });

  it("gives a new order to one of two blocks that share an order", () => {
    const tied = [
      { id: "a", order: "4", markdown: "Pots" },
      { id: "b", order: "4", markdown: "Seeds" },
    ];
    const changes = blockChanges(tied, tied.map(lineOf));
    expect(changes).toHaveLength(1);
    const moved = changes[0];
    if (moved?.kind !== "move") throw new Error("Expected a move.");
    const orders = tied.map(({ id, order }) => (id === moved.blockId ? moved.order : order));
    expect((orders[0] ?? "") < (orders[1] ?? "")).toBe(true);
  });
});
