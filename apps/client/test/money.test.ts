import { describe, expect, it } from "vitest";
import { describeMoney } from "../src/budget/money";

describe("describeMoney", () => {
  it("writes an amount in the currency's symbol, with its minor units only when it has some", () => {
    expect(describeMoney(576_000, "USD", { locale: "en-US" })).toBe("$5,760");
    expect(describeMoney(1_199, "USD", { locale: "en-US" })).toBe("$11.99");
    expect(describeMoney(1_150, "EUR", { locale: "de-DE" })).toBe("11,50\u00a0€");
  });

  it("rounds to whole units, half up, when asked", () => {
    expect(describeMoney(575_950, "USD", { whole: true, locale: "en-US" })).toBe("$5,760");
    expect(describeMoney(575_949, "USD", { whole: true, locale: "en-US" })).toBe("$5,759");
  });

  it("counts a currency without minor units in whole units", () => {
    expect(describeMoney(5_760, "JPY", { locale: "en-US" })).toBe("¥5,760");
  });

  it("writes the number alone until the household has a currency, or for one it doesn't know", () => {
    expect(describeMoney(1_199, "", { locale: "en-US" })).toBe("11.99");
    expect(describeMoney(576_000, "XYZ1", { locale: "en-US" })).toBe("5,760");
  });
});
