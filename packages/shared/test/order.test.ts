import { describe, expect, it } from "vitest";
import { isPosition, positionLimit } from "../src/order";

describe("isPosition", () => {
  it("takes digits and letters that don't end in 0, up to the longest", () => {
    for (const position of ["1", "a0Z", "z".repeat(positionLimit)]) {
      expect(isPosition(position)).toBe(true);
    }
  });

  it("refuses anything else", () => {
    for (const position of ["", "a0", "a-b", "é", "z".repeat(positionLimit + 1)]) {
      expect(isPosition(position)).toBe(false);
    }
  });
});
