import { describe, expect, it } from "vitest";
import { typingPause } from "../src/text/block-drafts";
import { LineUndo } from "../src/text/line-undo";
import type { Line, Typing } from "../src/text/lines";

function typing(...texts: [string, string][]): Typing {
  const lines = texts.map(([id, text]): Line => ({ id, kind: "paragraph", depth: 0, text }));
  const last = lines[lines.length - 1]?.id ?? "";
  return { lines, caret: { lineId: last, selection: { start: 0, end: 0 } }, picked: null };
}

describe("LineUndo", () => {
  it("takes back changes one at a time, newest first", () => {
    const undo = new LineUndo();
    const first = typing(["a", "Pots"]);
    const second = typing(["a", "Pots"], ["b", "Seeds"]);
    undo.keep(first, null, 0);
    undo.keep(second, null, 10);
    const now = typing(["a", "Pots"], ["b", "Seeds"], ["c", "Soil"]);
    expect(undo.undo(now, () => "x")).toEqual(second);
    expect(undo.undo(second, () => "x")).toEqual(first);
    expect(undo.undo(first, () => "x")).toBeNull();
  });

  it("joins typing in one line until it pauses", () => {
    const undo = new LineUndo();
    undo.keep(typing(["a", ""]), "a", 0);
    undo.keep(typing(["a", "P"]), "a", typingPause - 1);
    undo.keep(typing(["a", "Po"]), "a", 2 * typingPause);
    expect(undo.undo(typing(["a", "Pot"]), () => "x")).toEqual(typing(["a", "Po"]));
    expect(undo.undo(typing(["a", "Po"]), () => "x")).toEqual(typing(["a", ""]));
  });

  it("starts a new change for typing in another line", () => {
    const undo = new LineUndo();
    undo.keep(typing(["a", ""], ["b", ""]), "a", 0);
    undo.keep(typing(["a", "P"], ["b", ""]), "b", 1);
    expect(undo.undo(typing(["a", "P"], ["b", "S"]), () => "x")).toEqual(
      typing(["a", "P"], ["b", ""]),
    );
  });

  it("brings lines gone since back with new ids, in every change before too", () => {
    const undo = new LineUndo();
    undo.keep(typing(["a", "Pots"], ["b", "Seeds"]), null, 0);
    undo.keep(typing(["a", "Pots"], ["b", "Seeds!"]), null, 1);
    let made = 0;
    const newId = () => {
      made += 1;
      return `new${made}`;
    };
    const back = undo.undo(typing(["a", "PotsSeeds!"]), newId);
    expect(back).toEqual(typing(["a", "Pots"], ["new1", "Seeds!"]));
    expect(undo.undo(back ?? typing(), newId)).toEqual(typing(["a", "Pots"], ["new1", "Seeds"]));
  });

  it("forgets every change", () => {
    const undo = new LineUndo();
    undo.keep(typing(["a", "Pots"]), null, 0);
    undo.forget();
    expect(undo.undo(typing(["a", "Pots"]), () => "x")).toBeNull();
  });
});
