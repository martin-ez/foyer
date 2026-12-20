import type { TextRun } from "@foyer/shared";
import { describe, expect, it } from "vitest";
import {
  codePointsBefore,
  indexAfterCodePoints,
  readTypedText,
  selectionKeptIn,
  typedTextOf,
  wordsIndexOf,
  wrapSelection,
} from "../src/text/typed-text";

const plain = (text: string): TextRun => ({ text, bold: false, italic: false });
const bold = (text: string): TextRun => ({ text, bold: true, italic: false });
const italic = (text: string): TextRun => ({ text, bold: false, italic: true });
const both = (text: string): TextRun => ({ text, bold: true, italic: true });

describe("readTypedText", () => {
  it("styles stretches between stars, as Markdown does", () => {
    expect(readTypedText("Get **oat** milk, *not* ***dairy***")).toEqual([
      plain("Get "),
      bold("oat"),
      plain(" milk, "),
      italic("not"),
      plain(" "),
      both("dairy"),
    ]);
  });

  it("styles stretches inside others", () => {
    expect(readTypedText("**bold *and italic* bold**")).toEqual([
      bold("bold "),
      both("and italic"),
      bold(" bold"),
    ]);
  });

  it("keeps stars that don't open and close a stretch as typed", () => {
    expect(readTypedText("5 * 3 = 15")).toEqual([plain("5 * 3 = 15")]);
    expect(readTypedText("**unclosed")).toEqual([plain("**unclosed")]);
    expect(readTypedText("** spaced **")).toEqual([plain("** spaced **")]);
    expect(readTypedText("a ****** b")).toEqual([plain("a ****** b")]);
  });

  it("reads plain text as one run, and nothing as none", () => {
    expect(readTypedText("Buy milk")).toEqual([plain("Buy milk")]);
    expect(readTypedText("")).toEqual([]);
  });
});

describe("typedTextOf", () => {
  it("puts each style's stars around it, reading back as the same runs", () => {
    const runs = [plain("Get "), bold("oat"), plain(" milk, "), italic("not"), both("!")];
    const typed = typedTextOf(runs);
    expect(typed).toBe("Get **oat** milk, *not****!***");
    expect(readTypedText("Get **oat** milk, *not* ***!***")).toEqual([
      ...runs.slice(0, 4),
      plain(" "),
      both("!"),
    ]);
  });
});

describe("wrapSelection", () => {
  it("puts a style's stars around the selection, leaving out spaces at its ends", () => {
    expect(wrapSelection("Get oat milk", { start: 3, end: 8 }, "bold")).toEqual({
      text: "Get **oat** milk",
      selection: { start: 6, end: 9 },
    });
    expect(wrapSelection("Get oat milk", { start: 4, end: 7 }, "italic")).toEqual({
      text: "Get *oat* milk",
      selection: { start: 5, end: 8 },
    });
  });

  it("puts the stars at the cursor when nothing is selected", () => {
    expect(wrapSelection("Get ", { start: 4, end: 4 }, "bold")).toEqual({
      text: "Get ****",
      selection: { start: 6, end: 6 },
    });
  });
});

describe("wordsIndexOf", () => {
  it("counts the words before an index, leaving out the stars that style them", () => {
    const typed = "Get **oat** milk";
    expect(wordsIndexOf(typed, 0)).toBe(0);
    expect(wordsIndexOf(typed, 4)).toBe(4);
    expect(wordsIndexOf(typed, 6)).toBe(4);
    expect(wordsIndexOf(typed, 9)).toBe(7);
    expect(wordsIndexOf(typed, 11)).toBe(7);
    expect(wordsIndexOf(typed, typed.length)).toBe("Get oat milk".length);
  });

  it("counts stars that don't style anything as words", () => {
    expect(wordsIndexOf("2 * 3 = 6", 5)).toBe(5);
    expect(wordsIndexOf("**open", 6)).toBe(6);
  });
});

describe("codePointsBefore and indexAfterCodePoints", () => {
  it("count characters outside the Basic Multilingual Plane once", () => {
    const text = "Buy 🍞 and 🧀";
    const cheese = text.indexOf("🧀");
    expect(codePointsBefore(text, cheese)).toBe(10);
    expect(indexAfterCodePoints(text, 10)).toBe(cheese);
    expect(indexAfterCodePoints(text, 11)).toBe(text.length);
  });

  it("stop at the text's ends", () => {
    expect(codePointsBefore("milk", -2)).toBe(0);
    expect(codePointsBefore("milk", 99)).toBe(4);
    expect(indexAfterCodePoints("milk", 99)).toBe(4);
  });
});

describe("selectionKeptIn", () => {
  const caret = (at: number) => ({ start: at, end: at });

  it("keeps the caret beside the same words when words come before it", () => {
    const now = selectionKeptIn("Bark chips", "Pine Bark chips", caret("Bark ".length));
    expect(now).toEqual(caret("Pine Bark ".length));
  });

  it("keeps the caret beside the same words when words before it go", () => {
    const now = selectionKeptIn("Pine Bark chips", "Bark chips", caret("Pine Bark ".length));
    expect(now).toEqual(caret("Bark ".length));
  });

  it("keeps the caret where it was when words come or go after it", () => {
    expect(selectionKeptIn("Bark chips", "Bark chips and mulch", caret(4))).toEqual(caret(4));
    expect(selectionKeptIn("Bark chips and mulch", "Bark chips", caret(4))).toEqual(caret(4));
  });

  it("keeps the caret where it was when words come right at it", () => {
    expect(selectionKeptIn("Bark chips", "Bark pine chips", caret("Bark ".length))).toEqual(
      caret("Bark ".length),
    );
    expect(selectionKeptIn("Bark chips", "Pine Bark chips", caret(0))).toEqual(caret(0));
  });

  it("keeps the caret at the end of the line when words before it change", () => {
    const now = selectionKeptIn(
      "Spread it thin",
      "Spread it thickly",
      caret("Spread it thin".length),
    );
    expect(now).toEqual(caret("Spread it thickly".length));
  });

  it("moves the caret among words that were replaced to the end of the new ones", () => {
    const now = selectionKeptIn("Bark chips today", "Bark mulch today", caret("Bark ch".length));
    expect(now).toEqual(caret("Bark mulch".length));
  });

  it("moves the caret among words that went to where they were", () => {
    const now = selectionKeptIn("Seeds and bulbs now", "Seeds", caret("Seeds and".length));
    expect(now).toEqual(caret("Seeds".length));
  });

  it("keeps each end of a selection across the change beside its own words", () => {
    const now = selectionKeptIn("Bark chips and mulch", "Bark pine chips and mulch", {
      start: 1,
      end: "Bark chips and".length,
    });
    expect(now).toEqual({ start: 1, end: "Bark pine chips and".length });
  });

  it("moves a selection among the words replaced to the end of the new ones", () => {
    const now = selectionKeptIn("Bark chips today", "Bark mulch today", { start: 6, end: 8 });
    expect(now).toEqual(caret("Bark mulch".length));
  });

  it("keeps the caret where it was when nothing changed", () => {
    expect(selectionKeptIn("Bark chips", "Bark chips", { start: 2, end: 7 })).toEqual({
      start: 2,
      end: 7,
    });
  });

  it("never puts the caret inside a character outside the Basic Multilingual Plane", () => {
    expect(selectionKeptIn("ab🐀", "🀀", caret(1))).toEqual(caret("🀀".length));
    expect(selectionKeptIn("Seeds 😀", "Seeds 😁", caret("Seeds 😀".length))).toEqual(
      caret("Seeds 😁".length),
    );
  });
});
