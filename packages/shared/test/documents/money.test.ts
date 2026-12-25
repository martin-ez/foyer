import {
  amountDecimal,
  amountTyped,
  amountWords,
  minorDigits,
  readAmount,
  roundAmountWords,
  titleAndAmount,
} from "@foyer/shared/documents";
import { describe, expect, it } from "vitest";

describe("an amount", () => {
  it("is written with its symbol, and with cents only when it has any", () => {
    expect(amountWords(2_100_00, "USD")).toBe("$2,100");
    expect(amountWords(14_50n, "USD")).toBe("$14.50");
    expect(amountWords(14_50, "EUR")).toBe("€14.50");
    expect(amountWords(1450, "JPY")).toBe("¥1,450");
    expect(amountWords(14_50, "")).toBe("14.50");
    expect(roundAmountWords(74_96, "USD")).toBe("$75");
  });

  it("is typed without a symbol, and nothing is typed for none", () => {
    expect(amountTyped(1_250_00, "USD")).toBe("1250");
    expect(amountTyped(12_50, "USD")).toBe("12.50");
    expect(amountTyped(0, "USD")).toBe("");
  });

  it("is a plain decimal for a program, with nothing left out", () => {
    expect(amountDecimal(1_250_00n, "USD")).toBe("1250");
    expect(amountDecimal(12_50, "USD")).toBe("12.50");
    expect(amountDecimal(-3_05, "EUR")).toBe("-3.05");
    expect(amountDecimal(0, "USD")).toBe("0");
    expect(amountDecimal(1250, "JPY")).toBe("1250");
  });

  it.each([
    ["14.50", 14_50],
    ["14.5", 14_50],
    ["14.", 14_00],
    ["14,50", 14_50],
    ["$1,200", 1_200_00],
    ["1,234,567.89", 1_234_567_89],
    ["12 €", 12_00],
  ])("is read from “%s”", (typed, amount) => {
    expect(readAmount(typed, "USD")).toBe(amount);
  });

  it.each(["", "a", "1.234", "12,00,00", "-5", "1e5", "999999999999999"])(
    "isn't read from “%s”",
    (typed) => {
      expect(readAmount(typed, "USD")).toBe(null);
    },
  );

  it("has as many digits after the point as its currency", () => {
    expect([minorDigits("USD"), minorDigits("JPY"), minorDigits("no")]).toEqual([2, 0, 2]);
    expect(readAmount("1200", "JPY")).toBe(1200);
    expect(readAmount("12.5", "JPY")).toBe(null);
  });
});

describe("what's typed for a budget item", () => {
  it.each([
    ["Newspaper 14.50", "Newspaper", 14_50],
    ["Ana’s salary $3,150 ", "Ana’s salary", 3_150_00],
    ["Newspaper", "Newspaper", null],
    ["14.50", "14.50", null],
    ["Rent 0", "Rent 0", null],
    ["Gym in 2nd street", "Gym in 2nd street", null],
    ["", "", null],
  ])("“%s” is “%s” and %s", (typed, title, amount) => {
    expect(titleAndAmount(typed, "USD")).toEqual({ title, amount });
  });
});
