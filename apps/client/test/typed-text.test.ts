import type { TextRun } from "@foyer/shared";
import { describe, expect, it } from "vitest";
import {
  codePointsBefore,
  indexAfterCodePoints,
  readTypedText,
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
