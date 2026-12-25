import { describe, expect, it } from "vitest";
import { clearOfSides, lowestOn, widestOn } from "../src/frame/clear-of-sides";

const screen = 1194;
const width = 300;

const sidesOf = (at: number, wide = width) => {
  const left = clearOfSides(at, { width: wide, screen });
  return { left, right: left + wide };
};

describe("something kept clear of the sides of the screen", () => {
  it("stays where it's put when it fits there", () => {
    expect(sidesOf(400).left).toBe(400);
  });

  it.each([-500, -20, 0, 1100, screen, 5000])("is whole on the screen when put at %d", (at) => {
    const { left, right } = sidesOf(at);

    expect(left).toBeGreaterThan(0);
    expect(right).toBeLessThan(screen);
  });

  it("is as clear of the right side as of the left one", () => {
    expect(screen - sidesOf(screen).right).toBe(sidesOf(0).left);
  });

  it.each([-20, 400, screen])("fits at its widest when put at %d", (at) => {
    const { left, right } = sidesOf(at, widestOn(screen));

    expect(left).toBeGreaterThan(0);
    expect(right).toBeLessThan(screen);
  });
});

describe("something kept clear of the foot of the screen", () => {
  it.each([20, 50, 300])("is whole on the screen at its lowest when it's %d tall", (height) => {
    const tall = 834;

    expect(lowestOn(tall, height) + height).toBeLessThan(tall);
  });
});
