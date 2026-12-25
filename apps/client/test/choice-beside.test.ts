import { describe, expect, it } from "vitest";
import { choiceBeside } from "../src/design/choice-beside";

describe("the choice an arrow key goes to", () => {
  const grid = [0, 40, 80, 0, 40, 80, 0, 40];

  it("is the one before or after with ← and →, also in another row", () => {
    expect(choiceBeside(grid, 1, "ArrowRight")).toBe(2);
    expect(choiceBeside(grid, 2, "ArrowRight")).toBe(3);
    expect(choiceBeside(grid, 3, "ArrowLeft")).toBe(2);
  });

  it("is the one above or below with ↑ and ↓", () => {
    expect(choiceBeside(grid, 1, "ArrowDown")).toBe(4);
    expect(choiceBeside(grid, 4, "ArrowUp")).toBe(1);
  });

  it("is the nearest one in a row with fewer", () => {
    expect(choiceBeside(grid, 5, "ArrowDown")).toBe(7);
    expect(choiceBeside([0, 150, 0], 1, "ArrowDown")).toBe(2);
  });

  it("is the first in the row above for one as wide as the row", () => {
    expect(choiceBeside([0, 150, 0], 2, "ArrowUp")).toBe(0);
  });

  it("goes on at the other end past either one", () => {
    expect(choiceBeside(grid, 7, "ArrowRight")).toBe(0);
    expect(choiceBeside(grid, 0, "ArrowLeft")).toBe(7);
    expect(choiceBeside(grid, 7, "ArrowDown")).toBe(1);
    expect(choiceBeside(grid, 0, "ArrowUp")).toBe(6);
  });

  it("is the one before or after with any arrow in a list or a single row", () => {
    const [list, row] = [
      [16, 16, 16],
      [0, 60, 120],
    ];
    for (const choices of [list, row]) {
      expect(choiceBeside(choices, 1, "ArrowDown")).toBe(2);
      expect(choiceBeside(choices, 1, "ArrowRight")).toBe(2);
      expect(choiceBeside(choices, 1, "ArrowUp")).toBe(0);
      expect(choiceBeside(choices, 1, "ArrowLeft")).toBe(0);
    }
  });

  it("is itself when there's no other", () => {
    expect(choiceBeside([16], 0, "ArrowDown")).toBe(0);
    expect(choiceBeside([16], 0, "ArrowRight")).toBe(0);
  });

  it("is none with another key, or from none of them", () => {
    expect(choiceBeside(grid, 1, "Enter")).toBeNull();
    expect(choiceBeside(grid, 1, "Tab")).toBeNull();
    expect(choiceBeside(grid, -1, "ArrowDown")).toBeNull();
  });
});
