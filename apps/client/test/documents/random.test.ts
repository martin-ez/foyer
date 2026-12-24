import { describe, expect, it } from "vitest";
import { randomFrom } from "../../src/documents/design/random";

const some = (seed: string) => Array.from({ length: 1000 }, randomFrom(seed));

describe("randomFrom", () => {
  it("gives the same numbers for the same seed, and others for another", () => {
    expect(some("today")).toEqual(some("today"));
    expect(some("today")).not.toEqual(some("inbox"));
  });

  it("gives numbers from 0 to 1, all over", () => {
    const numbers = some("today");
    expect(Math.min(...numbers)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...numbers)).toBeLessThan(1);
    expect(numbers.reduce((sum, each) => sum + each) / numbers.length).toBeCloseTo(0.5, 1);
  });
});
