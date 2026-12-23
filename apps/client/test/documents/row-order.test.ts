import { describe, expect, it } from "vitest";
import { indexAfter, rowBefore } from "../../src/documents/frame/row-order";

describe("where a dragged row goes", () => {
  it("changes once it's over half of the next row", () => {
    expect(indexAfter(1, 23, 48, 5)).toBe(1);
    expect(indexAfter(1, 25, 48, 5)).toBe(2);
    expect(indexAfter(1, -25, 48, 5)).toBe(0);
  });

  it("never leaves the list", () => {
    expect(indexAfter(1, -500, 48, 5)).toBe(0);
    expect(indexAfter(1, 900, 48, 5)).toBe(4);
  });
});

describe("the row a moved one goes after", () => {
  const ids = ["home", "christmas", "garden"];

  it("is the one above its new place", () => {
    expect(rowBefore(ids, 0, 2)).toBe("garden");
    expect(rowBefore(ids, 2, 1)).toBe("home");
  });

  it("is none when it goes first", () => {
    expect(rowBefore(ids, 2, 0)).toBeNull();
  });

  it("is nothing to change when it stays", () => {
    expect(rowBefore(ids, 1, 1)).toBeUndefined();
  });
});
