import type { TextStyle } from "react-native";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  cutToFit,
  cutToLines,
  fitOf,
  inSize,
  linesIn,
  wholeLine,
  widestWord,
} from "../src/design/fitting";
import { leastName } from "../src/design/tokens";

const set: TextStyle = { fontFamily: "Gabarito", fontSize: 20, fontWeight: 600 };
const letter = 11;
const roundedUp = 1;

beforeEach(() => {
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => null }) });
  return () => vi.unstubAllGlobals();
});

describe("widestWord", () => {
  const needs = (words: string, own = set) => widestWord(words, own);

  it("needs as much room as the longest word, however many there are", () => {
    expect(needs("Electric company")).toBe(7 * letter + 1 * letter + roundedUp);
    expect(needs("Car")).toBe(3 * letter + roundedUp);
    expect(needs("")).toBe(roundedUp);
  });

  it("counts what a line can break after or between as words of their own", () => {
    expect(needs("mother-in-law")).toBe(needs("mother-"));
    expect(needs("東京旅行")).toBe(needs("東"));
    expect(needs("a/b")).toBe(3 * letter + roundedUp);
  });

  it("keeps what closes a word with it, since a line never breaks before that", () => {
    expect(needs("“Kindergar…” is gone")).toBe(12 * letter + roundedUp);
    expect(needs("(mother-in-law-)")).toBe(needs("(mother-"));
  });

  it("counts how much closer together a title's letters are", () => {
    expect(needs("Expenses", { ...set, letterSpacing: -1 })).toBe(needs("Expenses") - 8);
  });
});

describe("wholeLine", () => {
  it("needs room for all the words and the spaces between them", () => {
    expect(wholeLine("Sunday 3", set)).toBe(8 * letter + roundedUp);
  });
});

describe("fitOf", () => {
  it("leaves a name as it is while its widest word fits", () => {
    expect(fitOf(100, 20, 100)).toBeNull();
  });

  it("leaves a name as it is while nobody knows its room", () => {
    expect(fitOf(100, 20, 0)).toBeNull();
  });

  it("makes the letters only as small as the widest word needs", () => {
    expect(fitOf(100, 40, 80)).toEqual({ size: 32, within: null });
    expect(fitOf(100, 40, 79)).toEqual({ size: 31.5, within: null });
  });

  it("cuts words short once the smallest letters are too large", () => {
    expect(fitOf(100, 40, 20)).toEqual({ size: leastName, within: 19 });
  });

  it("never makes small letters larger", () => {
    expect(fitOf(100, 11, 50)).toEqual({ size: 11, within: 49 });
  });
});

describe("cutToFit", () => {
  const cut = (words: string, letters: number) =>
    cutToFit(words, set, letters * letter + roundedUp);

  it("cuts only the words that are too wide", () => {
    expect(cut("Kindergarten at nine", 6)).toBe("Kinde… at nine");
    expect(cut("Order the goose", 5)).toBe("Order the goose");
  });

  it("cuts a word with hyphens at the first part that's too wide", () => {
    expect(cut("see well-documented-things", 6)).toBe("see well-docum…");
  });

  it("closes the quotes or the brackets around a word it cuts", () => {
    expect(cut("“Kindergarten” is gone", 7)).toBe("“Kind…” is gone");
    expect(cut("“Kindergar…” is gone", 7)).toBe("“Kind…” is gone");
    expect(cut("Ticket (Kindergarten)", 7)).toBe("Ticket (Kind…)");
  });

  it("leaves only the dots where not even a letter fits", () => {
    expect(cut("Boiler", 1)).toBe("…");
    expect(cutToFit("Boiler service", set, 1)).toBe("… …");
  });
});

describe("inSize", () => {
  it("brings the lines and the letters as much closer together as the letters are smaller", () => {
    const title: TextStyle = { ...set, lineHeight: 24, letterSpacing: -1 };
    expect(inSize(title, 10)).toEqual({
      ...title,
      fontSize: 10,
      lineHeight: 12,
      letterSpacing: -0.5,
    });
    expect(inSize(set, 20).letterSpacing).toBeUndefined();
  });
});

const roomFor = (letters: number) => letters * letter + roundedUp;

describe("linesIn", () => {
  const lines = (words: string, letters: number) => linesIn(words, set, roomFor(letters));

  it("keeps words on one line while they fit", () => {
    expect(lines("Order the goose", 15)).toEqual(["Order the goose"]);
    expect(lines("", 5)).toEqual([""]);
  });

  it("breaks between words, where a space needs no room at the end of a line", () => {
    expect(lines("Order the goose", 9)).toEqual(["Order the ", "goose"]);
    expect(lines("Order the goose", 8)).toEqual(["Order ", "the ", "goose"]);
  });

  it("breaks after a hyphen, and between letters that are words by themselves", () => {
    expect(lines("my mother-in-law", 10)).toEqual(["my mother-", "in-law"]);
    expect(lines("東京旅行", 3)).toEqual(["東京旅", "行"]);
  });

  it("leaves a word wider than the room on a line of its own", () => {
    expect(lines("a Kindergarten day", 5)).toEqual(["a ", "Kindergarten ", "day"]);
  });
});

describe("cutToLines", () => {
  const cut = (words: string, letters: number, most: number) =>
    cutToLines(words, set, roomFor(letters), most);

  it("leaves words alone that take no more lines than there are", () => {
    expect(cut("Order the goose", 9, 2)).toBe("Order the goose");
    expect(cut("Order the goose", 9, Number.POSITIVE_INFINITY)).toBe("Order the goose");
  });

  it("ends the last line in dots, after a whole word", () => {
    expect(cut("Order the goose at the market", 13, 2)).toBe("Order the goose at the…");
    expect(cut("Order the goose at the market", 13, 1)).toBe("Order the…");
  });

  it("leaves out a word that leaves the dots no room", () => {
    expect(cut("Order the goose", 9, 1)).toBe("Order…");
  });

  it("leaves out what closed or broke the word it ends after", () => {
    expect(cut("Garden party, by the pond", 14, 1)).toBe("Garden party…");
    expect(cut("Garden – by the pond", 9, 1)).toBe("Garden…");
    expect(cut("my mother-in-law", 11, 1)).toBe("my…");
  });

  it("never doubles the dots of a word that was cut already", () => {
    expect(cut("see well-docum… things", 11, 2)).toBe("see well-docum…");
    expect(cut("Kinde… at nine", 6, 1)).toBe("Kinde…");
  });

  it("ends on the line before when the dots have no room after a word alone on the last", () => {
    expect(cut("Order chocolate today", 9, 2)).toBe("Order…");
  });

  it("cuts only a first word that leaves the dots no room", () => {
    expect(cut("chocolate for everyone", 9, 2)).toBe("chocolate for…");
    expect(cut("chocolate for everyone", 9, 1)).toBe("chocolat…");
    expect(cut("well-documented things", 5, 1)).toBe("well…");
  });

  it("leaves only one row of dots of words that were cut to nothing", () => {
    expect(cutToLines("… … …", set, 1, 2)).toBe("…");
  });

  it("ends after any letter that's a word by itself", () => {
    expect(cut("東京旅行", 3, 1)).toBe("東京…");
  });
});
