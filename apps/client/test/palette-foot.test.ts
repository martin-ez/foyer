import { describe, expect, it } from "vitest";
import { paletteOverFoot } from "../src/shell/palette-foot";

const inWindow = { windowWidth: 834, windowHeight: 1210 };

describe("how far iPadOS's palette reaches up over the window's foot", () => {
  it("reaches from its top down while it lies across the foot", () => {
    const lying = { x: 118, y: 1083, width: 598, height: 107, ...inWindow };

    expect(paletteOverFoot(lying)).toBe(1210 - 1083);
  });

  it("reaches from its top down while it's tucked into a corner at the foot", () => {
    const lying = { x: 744, y: 1120, width: 70, height: 70, ...inWindow };

    expect(paletteOverFoot(lying)).toBe(1210 - 1120);
  });

  it("doesn't reach the foot while it's tucked into a top corner", () => {
    const lying = { x: 20, y: 30, width: 70, height: 70, ...inWindow };

    expect(paletteOverFoot(lying)).toBe(0);
  });

  it("doesn't reach the foot while it lies along a side, though it ends near the foot", () => {
    const lying = { x: 744, y: 400, width: 70, height: 700, ...inWindow };

    expect(paletteOverFoot(lying)).toBe(0);
  });

  it("doesn't reach the foot while it's hidden", () => {
    expect(paletteOverFoot(null)).toBe(0);
  });
});
