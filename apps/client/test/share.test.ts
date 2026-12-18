import { describe, expect, it } from "vitest";
import { formatShare } from "../src/budget/share";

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
