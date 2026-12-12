import { describe, expect, it } from "vitest";
import { travelReach } from "../src/shell/paper-travel";

describe("travelReach", () => {
  it("takes a paper off the desk's left edge, and brings one in from its right", () => {
    expect(travelReach({ x: 0, width: 390 }, 390, null)).toEqual([-390, 0, 390]);
    expect(travelReach({ x: 600, width: 500 }, 1194, null)).toEqual([-1100, 0, 594]);
    expect(travelReach({ x: 900, width: 500 }, 1194, null)).toEqual([-1400, 0, 500]);
  });

  it("brings a paper from where it lay before the layout changed", () => {
    expect(travelReach({ x: 0, width: 600 }, 600, 380)).toEqual([-600, 0, 380]);
    expect(travelReach({ x: 607, width: 500 }, 1194, 0)).toEqual([-1107, 0, -607]);
  });

  it("brings it in no further right than the desk's edge", () => {
    expect(travelReach({ x: 0, width: 375 }, 375, 700)).toEqual([-375, 0, 375]);
  });
});
