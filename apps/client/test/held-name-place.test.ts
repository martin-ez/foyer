import { describe, expect, it } from "vitest";
import { placeOfName } from "../src/calendar/held-name-place";
import { widestOn } from "../src/frame/clear-of-sides";

const screen = 390;
const width = 180;
const [byMouse, byFinger] = [true, false];

const sidesOf = (x: number, wide = width) => {
  const place = placeOfName({ x, y: 300 }, byFinger, { width: wide, screen });
  return { left: place.x, right: place.x + wide };
};

describe("the name of what's held", () => {
  it("follows what holds it across the screen", () => {
    expect(sidesOf(210).left - sidesOf(200).left).toBe(10);
  });

  it("goes under the mouse, and over the finger so it doesn't hide it", () => {
    const at = { x: 200, y: 300 };

    expect(placeOfName(at, byMouse, { width, screen }).y).toBeGreaterThan(at.y);
    expect(placeOfName(at, byFinger, { width, screen }).y).toBeLessThan(at.y);
  });

  it.each([0, 20, 200, 370, screen])("stays whole on the screen when held at %d", (x) => {
    const { left, right } = sidesOf(x);

    expect(left).toBeGreaterThan(0);
    expect(right).toBeLessThan(screen);
  });

  it("is as clear of the right side of the screen as of the left one", () => {
    expect(screen - sidesOf(screen).right).toBe(sidesOf(0).left);
  });

  it.each([0, 200, screen])("fits at its widest when held at %d", (x) => {
    const { left, right } = sidesOf(x, widestOn(screen));

    expect(left).toBeGreaterThan(0);
    expect(right).toBeLessThan(screen);
  });
});
