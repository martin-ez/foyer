import { describe, expect, it } from "vitest";
import {
  amountIn,
  amountSoFar,
  type Key,
  keyOf,
  rateIn,
  rateSoFar,
  typedWith,
} from "../../src/documents/budget/keypad";

const after = (before: string, pressed: string, digits = 2) => {
  let typed: string | null = null;
  for (const each of pressed) {
    const key: Key | null = each === "<" ? "erase" : keyOf(each);
    typed = (key && typedWith({ typed, before, digits }, key)) ?? typed;
  }
  return typed;
};

describe("the keys for an amount", () => {
  it("start over from nothing, and take away from what was there", () => {
    expect(after("85", "60")).toBe("60");
    expect(after("85", "<")).toBe("8");
    expect(after("85", "<<")).toBe("");
  });

  it("take a point once, and no more after it than the currency has", () => {
    expect(after("", "14.5.09")).toBe("14.50");
    expect(after("", ",5")).toBe(".5");
    expect(after("", "14.5", 0)).toBe("145");
    expect(after("", "1234567890")).toBe("12345678");
  });

  it("are a keyboard's digits, points and Backspace, and nothing else", () => {
    expect(["7", ".", ",", "Backspace", "e", "Enter"].map(keyOf)).toEqual([
      "7",
      ".",
      ".",
      "erase",
      null,
      null,
    ]);
  });
});

describe("a number while it's typed", () => {
  it("is an amount in the currency's smallest units", () => {
    expect(["", ".", ".5", "14.", "14.5", "1250"].map((typed) => amountIn(typed, "USD"))).toEqual([
      0, 0, 50, 14_00, 14_50, 1250_00,
    ]);
    expect(amountIn("1250", "JPY")).toBe(1250);
  });

  it("is said as it's typed, with its point", () => {
    expect(["", "1250.", "1250.5"].map((typed) => amountSoFar(typed, "USD"))).toEqual([
      "$0",
      "$1,250.",
      "$1,250.5",
    ]);
    expect(["", "19.", "19.9"].map(rateSoFar)).toEqual(["0%", "19.%", "19.9%"]);
  });

  it("is a yearly rate in hundredths of a percent, up to the most a Debt has", () => {
    expect(["", ".", "19.9", "1000.1"].map(rateIn)).toEqual([0, 0, 19_90, null]);
  });
});
