import type { TextStyle } from "react-native";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cutToFit, fitOf, wholeLine, widestWord } from "../src/design/fitting";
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
  });
});
