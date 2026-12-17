import { describe, expect, it } from "vitest";
import { formatMoney, formatShare } from "../src/budget/money";

describe("formatMoney", () => {
  it("leaves the cents out of a whole amount", () => {
    expect(formatMoney(400800, "USD", "en-US")).toBe("$4,008");
  });

  it("shows the cents of an amount that isn't whole", () => {
    expect(formatMoney(1199, "USD", "en-US")).toBe("$11.99");
  });

  it("follows the currency's own minor units", () => {
    expect(formatMoney(1500, "JPY", "en-US")).toBe("¥1,500");
  });

  it("follows the place's way of writing money", () => {
    expect(formatMoney(123456, "EUR", "de-DE")).toBe("1.234,56\u00a0€");
  });

  it("shows a plain number before the household has a currency", () => {
    expect(formatMoney(400800, "", "en-US")).toBe("4,008");
    expect(formatMoney(1199, "", "en-US")).toBe("11.99");
  });

  it("shows a plain number for a currency it can't read", () => {
    expect(formatMoney(1199, "dollars", "en-US")).toBe("11.99");
  });
});

describe("formatShare", () => {
  it("rounds a part of a whole to a whole percentage", () => {
    expect(formatShare(3325, 5760, "en-US")).toBe("58%");
  });

  it("says a part too small to round to one percent is less than one", () => {
    expect(formatShare(1, 1000, "en-US")).toBe("<1%");
  });

  it("has nothing to say without a whole", () => {
    expect(formatShare(0, 0, "en-US")).toBeNull();
  });
});
