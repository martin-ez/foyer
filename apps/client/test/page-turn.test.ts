import { describe, expect, it } from "vitest";
import { leafAngle, turnSteps } from "../src/page/page-turn";

describe("the angle of a page as it turns", () => {
  it("lies flat across the whole page, and stands on its edge across none of it", () => {
    expect(leafAngle(1)).toBe(0);
    expect(leafAngle(0)).toBe(90);
    expect(leafAngle(0.5)).toBeCloseTo(60);
  });

  it("stays between flat and on its edge", () => {
    expect(leafAngle(1.5)).toBe(0);
    expect(leafAngle(-0.5)).toBe(90);
  });

  it("steps along a whole turn in order", () => {
    expect(turnSteps[0]).toBe(0);
    expect(turnSteps.at(-1)).toBe(1);
    expect([...turnSteps].sort((a, b) => a - b)).toEqual(turnSteps);
  });
});
