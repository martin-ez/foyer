import { describe, expect, it } from "vitest";
import { curveAt } from "../../src/documents/design/curve";
import { type Curve, paces } from "../../src/documents/design/tokens";

const even: Curve = [0, 0, 1, 1];
const evenBothEnds: Curve = [0.42, 0, 0.58, 1];

describe("curveAt", () => {
  it("starts where the move starts, ends where it ends, and stays there", () => {
    const { curve } = paces.open;
    expect([-1, 0, 1, 2].map((share) => curveAt(curve, share))).toEqual([0, 0, 1, 1]);
  });

  it("gets as far as the time that's gone by on an even curve", () => {
    expect(curveAt(even, 0.3)).toBeCloseTo(0.3);
  });

  it("is half way at half the time on a curve that's the same at both ends", () => {
    expect(curveAt(evenBothEnds, 0.5)).toBeCloseTo(0.5);
    expect(curveAt(evenBothEnds, 0.1)).toBeLessThan(0.1);
  });
});
