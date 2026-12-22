import { describe, expect, it } from "vitest";
import { trackAt } from "../../src/documents/design/moved-look";
import { lineDrawn, tickDrawn, tickingTakes } from "../../src/documents/design/ticking";

describe("ticking an item", () => {
  it("draws the tick, then crosses out each line of words in turn", () => {
    const tickDone = tickingTakes(0);
    expect(trackAt(tickDrawn, 0)).toBe(0);
    expect(trackAt(tickDrawn, tickDone)).toBe(1);
    expect(trackAt(lineDrawn(0), tickDone)).toBe(0);
    expect(trackAt(lineDrawn(0), tickingTakes(1))).toBe(1);
    expect(trackAt(lineDrawn(1), tickingTakes(1))).toBe(0);
    expect(trackAt(lineDrawn(1), tickingTakes(2))).toBe(1);
  });
});
