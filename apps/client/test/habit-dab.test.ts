import { describe, expect, it } from "vitest";
import { dabBox, dabOutlines } from "../src/design/habit-dab";

const numbersIn = (outline: string) => (outline.match(/-?[\d.]+/g) ?? []).map(Number);

describe("the dab behind a habit's mark", () => {
  it("is a few coats, each with edges of its own", () => {
    const coats = dabOutlines("read");
    expect(new Set(coats).size).toBe(4);
  });

  it("looks the same each time for a habit, and otherwise for another", () => {
    expect(dabOutlines("read")).toEqual(dabOutlines("read"));
    expect(dabOutlines("read")).not.toEqual(dabOutlines("stretch"));
  });

  it("stays within its box, around its middle", () => {
    for (const seed of ["read", "stretch", "guitar"]) {
      for (const outline of dabOutlines(seed)) {
        const numbers = numbersIn(outline);
        expect(Math.min(...numbers)).toBeGreaterThan(0);
        expect(Math.max(...numbers)).toBeLessThan(dabBox);
        expect(Math.min(...numbers)).toBeLessThan(dabBox / 4);
        expect(Math.max(...numbers)).toBeGreaterThan((dabBox * 3) / 4);
      }
    }
  });
});
