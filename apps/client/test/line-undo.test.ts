import { describe, expect, it } from "vitest";
import { typingPause } from "../src/text/block-drafts";
import { type Elsewhere, LineUndo } from "../src/text/line-undo";
import type { Line, Typing } from "../src/text/lines";

function typing(...texts: [string, string][]): Typing {
  const lines = texts.map(([id, text]): Line => ({ id, kind: "paragraph", depth: 0, text }));
  const last = lines[lines.length - 1]?.id ?? "";
  return { lines, caret: { lineId: last, selection: { start: 0, end: 0 } }, picked: null };
}

function caretIn(lineId: string, at: Typing): Typing {
  return { ...at, caret: { lineId, selection: { start: 0, end: 0 } } };
}

function storedAs(now: Typing, held: readonly string[] = []): Elsewhere {
  const stored = new Map(now.lines.map((line) => [line.id, line]));
  return {
    held: new Set(held),
    behind: (line) => {
      const there = stored.get(line.id);
      return there !== undefined && there.text !== line.text;
    },
  };
}

const noNewIds = () => "x";

describe("LineUndo", () => {
  it("takes back changes one at a time, newest first", () => {
    const undo = new LineUndo();
    const first = typing(["a", "Pots"]);
    const second = typing(["a", "Pots"], ["b", "Seeds"]);
    const now = typing(["a", "Pots"], ["b", "Seeds"], ["c", "Soil"]);
    undo.keep(first, second.lines, null, 0);
    undo.keep(second, now.lines, null, 10);
    expect(undo.undo(now, noNewIds, storedAs(now))).toEqual(second);
    expect(undo.undo(second, noNewIds, storedAs(second))).toEqual(first);
    expect(undo.undo(first, noNewIds, storedAs(first))).toBeNull();
  });

  it("joins typing in one line until it pauses", () => {
    const undo = new LineUndo();
    undo.keep(typing(["a", ""]), typing(["a", "P"]).lines, "a", 0);
    undo.keep(typing(["a", "P"]), typing(["a", "Po"]).lines, "a", typingPause - 1);
    undo.keep(typing(["a", "Po"]), typing(["a", "Pot"]).lines, "a", 2 * typingPause);
    const now = typing(["a", "Pot"]);
    expect(undo.undo(now, noNewIds, storedAs(now))).toEqual(typing(["a", "Po"]));
    const back = typing(["a", "Po"]);
    expect(undo.undo(back, noNewIds, storedAs(back))).toEqual(typing(["a", ""]));
  });

  it("starts a new change for typing in another line", () => {
    const undo = new LineUndo();
    undo.keep(typing(["a", ""], ["b", ""]), typing(["a", "P"], ["b", ""]).lines, "a", 0);
    undo.keep(typing(["a", "P"], ["b", ""]), typing(["a", "P"], ["b", "S"]).lines, "b", 1);
    const now = typing(["a", "P"], ["b", "S"]);
    expect(undo.undo(now, noNewIds, storedAs(now))).toEqual(typing(["a", "P"], ["b", ""]));
  });

  it("brings lines the change deleted back with new ids, in every change before too", () => {
    const undo = new LineUndo();
    const joined = typing(["a", "PotsSeeds!"]);
    undo.keep(
      typing(["a", "Pots"], ["b", "Seeds"]),
      typing(["a", "Pots"], ["b", "Seeds!"]).lines,
      null,
      0,
    );
    undo.keep(typing(["a", "Pots"], ["b", "Seeds!"]), joined.lines, null, 1);
    let made = 0;
    const newId = () => {
      made += 1;
      return `new${made}`;
    };
    const back = undo.undo(joined, newId, storedAs(joined));
    expect(back).toEqual(typing(["a", "Pots"], ["new1", "Seeds!"]));
    const again = back ?? typing();
    expect(undo.undo(again, newId, storedAs(again))).toEqual(
      typing(["a", "Pots"], ["new1", "Seeds"]),
    );
  });

  it("leaves a line another device changed since as it is, taking back the rest", () => {
    const undo = new LineUndo();
    const before = caretIn("a", typing(["a", "Pots"], ["b", "Seeds"]));
    undo.keep(before, typing(["a", "Pots and pans"], ["b", "Seeds"]).lines, "a", 0);
    const now = caretIn("a", typing(["a", "Pots and pans"], ["b", "Seeds and bulbs"]));
    expect(undo.undo(now, noNewIds, storedAs(now))).toEqual(
      caretIn("a", typing(["a", "Pots"], ["b", "Seeds and bulbs"])),
    );
  });

  it("leaves a line this device changed as another device changed it since", () => {
    const undo = new LineUndo();
    const before = typing(["a", "Pots"], ["b", ""]);
    undo.keep(before, typing(["a", "Pots!"], ["b", ""]).lines, null, 0);
    const now = typing(["a", "Plants"], ["b", ""]);
    const elsewhere = { behind: (line: Line) => line.id === "a" && line.text !== "Plants" };
    expect(undo.undo(now, noNewIds, elsewhere)).toBeNull();
  });

  it("takes back a line this device changed whose stored text only reads differently", () => {
    const undo = new LineUndo();
    const before = caretIn("a", typing(["a", "Pot"], ["b", ""]));
    undo.keep(before, typing(["a", "Pots "], ["b", ""]).lines, null, 0);
    const now = typing(["a", "Pots"], ["b", ""]);
    const trimmed = { behind: (line: Line) => line.id === "a" && line.text.trim() !== "Pots" };
    expect(undo.undo(now, noNewIds, trimmed)).toEqual(before);
  });

  it("leaves a line someone else is writing in as it is", () => {
    const undo = new LineUndo();
    const before = caretIn("b", typing(["a", "Pots"], ["b", "Seeds"]));
    undo.keep(before, typing(["a", "Pots!"], ["b", "Seeds!"]).lines, null, 0);
    const now = caretIn("b", typing(["a", "Pots!"], ["b", "Seeds!"]));
    expect(undo.undo(now, noNewIds, storedAs(now, ["a"]))).toEqual(
      caretIn("b", typing(["a", "Pots!"], ["b", "Seeds"])),
    );
  });

  it("keeps a line another device changed between two changes", () => {
    const undo = new LineUndo();
    undo.keep(typing(["a", ""], ["b", "Seeds"]), typing(["a", "P"], ["b", "Seeds"]).lines, null, 0);
    const between = typing(["a", "P"], ["b", "Bulbs"]);
    undo.keep(between, typing(["a", "Po"], ["b", "Bulbs"]).lines, null, 1);
    const now = typing(["a", "Po"], ["b", "Bulbs"]);
    const back = undo.undo(now, noNewIds, storedAs(now));
    expect(back).toEqual(between);
    expect(undo.undo(between, noNewIds, storedAs(between))).toEqual(
      typing(["a", ""], ["b", "Bulbs"]),
    );
  });

  it("keeps a line another device changed while typing in another one went on", () => {
    const undo = new LineUndo();
    undo.keep(
      caretIn("a", typing(["a", ""], ["b", "Seeds"])),
      typing(["a", "P"], ["b", "Seeds"]).lines,
      "a",
      0,
    );
    undo.keep(
      caretIn("a", typing(["a", "P"], ["b", "Bulbs"])),
      typing(["a", "Po"], ["b", "Bulbs"]).lines,
      "a",
      1,
    );
    const now = caretIn("a", typing(["a", "Po"], ["b", "Bulbs"]));
    expect(undo.undo(now, noNewIds, storedAs(now))).toEqual(
      caretIn("a", typing(["a", ""], ["b", "Bulbs"])),
    );
  });

  it("keeps lines another device added since, where they were added", () => {
    const undo = new LineUndo();
    const before = caretIn("a", typing(["a", "Pots"], ["b", "Seeds"]));
    undo.keep(before, typing(["a", "Pots!"], ["b", "Seeds"]).lines, "a", 0);
    const now = caretIn(
      "a",
      typing(["new", "Gloves"], ["a", "Pots!"], ["c", "Soil"], ["b", "Seeds"]),
    );
    expect(undo.undo(now, noNewIds, storedAs(now))).toEqual(
      caretIn("a", typing(["new", "Gloves"], ["a", "Pots"], ["c", "Soil"], ["b", "Seeds"])),
    );
  });

  it("leaves a line deleted since deleted, its caret going to where it is now", () => {
    const undo = new LineUndo();
    const before = caretIn("b", typing(["a", "Pots"], ["b", "Seeds"]));
    undo.keep(before, typing(["a", "Pots!"], ["b", "Seeds!"]).lines, null, 0);
    const now = caretIn("a", typing(["a", "Pots!"]));
    expect(undo.undo(now, noNewIds, storedAs(now))).toEqual(caretIn("a", typing(["a", "Pots"])));
  });

  it("takes away a line the change made, unless another device changed it since", () => {
    const made = new LineUndo();
    const before = caretIn("a", typing(["a", "Pots"]));
    made.keep(before, typing(["a", "Pots"], ["b", ""]).lines, null, 0);
    const now = typing(["a", "Pots"], ["b", ""]);
    expect(made.undo(now, noNewIds, storedAs(now))).toEqual(before);

    const typedIn = new LineUndo();
    typedIn.keep(before, typing(["a", "Pots"], ["b", ""]).lines, null, 0);
    const changed = typing(["a", "Pots"], ["b", "Seeds"]);
    expect(typedIn.undo(changed, noNewIds, storedAs(changed))).toBeNull();
  });

  it("takes back a move, unless lines were moved since", () => {
    const undo = new LineUndo();
    const before = typing(["a", "Pots"], ["b", "Seeds"], ["c", "Soil"]);
    const moved = typing(["b", "Seeds"], ["a", "Pots"], ["c", "Soil"]);
    undo.keep(before, moved.lines, null, 0);
    const added = typing(["b", "Seeds"], ["a", "Pots"], ["d", "Gloves"], ["c", "Soil"]);
    expect(undo.undo(added, noNewIds, storedAs(added))).toEqual(
      typing(["a", "Pots"], ["d", "Gloves"], ["b", "Seeds"], ["c", "Soil"]),
    );

    const again = new LineUndo();
    again.keep(before, moved.lines, null, 0);
    const movedSince = typing(["c", "Soil"], ["b", "Seeds"], ["a", "Pots"]);
    expect(again.undo(movedSince, noNewIds, storedAs(movedSince))).toBeNull();
  });

  it("passes over a change with nothing left to take back, for the one before", () => {
    const undo = new LineUndo();
    undo.keep(
      typing(["a", ""], ["b", "Seeds"]),
      typing(["a", "Pots"], ["b", "Seeds"]).lines,
      null,
      0,
    );
    undo.keep(
      typing(["a", "Pots"], ["b", "Seeds"]),
      typing(["a", "Pots"], ["b", "Seeds!"]).lines,
      null,
      1,
    );
    const now = typing(["a", "Pots"], ["b", "Bulbs"]);
    expect(undo.undo(now, noNewIds, storedAs(now))).toEqual(typing(["a", ""], ["b", "Bulbs"]));
  });

  it("picks the lines picked before the change again, unless one of them has gone since", () => {
    const before = { ...typing(["a", "Pots"], ["b", "Seeds"]), picked: { from: "a", to: "b" } };
    const stepped = typing(["a", "Pots"], ["b", "Seeds"]).lines.map((line) => ({
      ...line,
      depth: 1,
    }));
    const undo = new LineUndo();
    undo.keep(before, stepped, null, 0);
    const now = { ...before, lines: stepped };
    expect(undo.undo(now, noNewIds, storedAs(now))).toEqual(before);

    const gone = new LineUndo();
    gone.keep(before, stepped, null, 0);
    const deleted = { ...before, lines: stepped.slice(1), picked: null };
    expect(gone.undo(deleted, noNewIds, storedAs(deleted))?.picked).toBeNull();
  });

  it("forgets every change", () => {
    const undo = new LineUndo();
    const now = typing(["a", "Pots"]);
    undo.keep(typing(["a", "Pot"]), now.lines, null, 0);
    undo.forget();
    expect(undo.undo(now, noNewIds, storedAs(now))).toBeNull();
  });
});
