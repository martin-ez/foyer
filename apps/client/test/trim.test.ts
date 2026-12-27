import { describe, expect, it } from "vitest";
import { unevenSides } from "../src/design/trim";

const row = { across: 60, long: 330 };

describe("the sides of a brushful of paint", () => {
  it("wander in and out, never past the edge or far into the paint", () => {
    const sides = unevenSides("read", row);
    for (const side of [sides.left, sides.right]) {
      expect(new Set(side).size).toBeGreaterThan(5);
      expect(Math.min(...side)).toBeGreaterThan(0);
      expect(Math.max(...side)).toBeLessThanOrEqual(5.5);
    }
    expect(sides.left).not.toEqual(sides.right);
  });

  it("are the same each time for a seed, and others for another", () => {
    expect(unevenSides("read", row)).toEqual(unevenSides("read", row));
    expect(unevenSides("read", row)).not.toEqual(unevenSides("stretch", row));
  });

  it("wander in proportion to how wide the paint is", () => {
    const [once, twice] = [row, { ...row, across: 120 }].map((size) => unevenSides("read", size));
    expect(twice?.left).toEqual(once?.left.map((inwards) => inwards * 2));
  });

  it("go from one end to the other of paint that's hardly long at all", () => {
    expect(unevenSides("read", { across: 60, long: 1 }).left.length).toBeGreaterThan(1);
  });
});
