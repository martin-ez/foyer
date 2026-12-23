import { expect, it } from "vitest";
import { amountWords } from "../../src/documents/household/amount-words";

it.each([
  [65000n, "EUR", "€650"],
  [1250n, "EUR", "€12.50"],
  [12000n, "USD", "$120"],
  [1200n, "JPY", "¥1,200"],
  [1250n, "", "12.50"],
])("%s of %s is %s", (amount, currency, words) => {
  expect(amountWords(amount, currency)).toBe(words);
});
