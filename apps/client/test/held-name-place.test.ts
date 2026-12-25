import { describe, expect, it } from "vitest";
import { placeOfName } from "../src/calendar/held-name-place";
import { widestOn } from "../src/frame/clear-of-sides";

const screen = { width: 390, height: 844 };
const name = { width: 180, height: 30 };
const [byMouse, byFinger] = [true, false];

const sidesOf = (x: number, width = name.width) => {
  const place = placeOfName({ x, y: 300 }, byFinger, { name: { ...name, width }, screen });
  return { left: place.x, right: place.x + width };
};

describe("the name of what's held", () => {
  it("follows what holds it across the screen", () => {
    expect(sidesOf(210).left - sidesOf(200).left).toBe(10);
  });

  it("goes under the mouse, and over the finger so it doesn't hide it", () => {
    const at = { x: 200, y: 300 };

    expect(placeOfName(at, byMouse, { name, screen }).y).toBeGreaterThan(at.y);
    expect(placeOfName(at, byFinger, { name, screen }).y).toBeLessThan(at.y);
  });

  it("stays whole on the screen under a mouse near its foot", () => {
    for (let y = 760; y <= screen.height; y += 1) {
      const place = placeOfName({ x: 200, y }, byMouse, { name, screen });
      expect(place.y + name.height).toBeLessThan(screen.height);
    }
  });

  it.each([0, 20, 200, 370, screen.width])("stays whole on the screen when held at %d", (x) => {
    const { left, right } = sidesOf(x);

    expect(left).toBeGreaterThan(0);
    expect(right).toBeLessThan(screen.width);
  });

  it("is as clear of the right side of the screen as of the left one", () => {
    expect(screen.width - sidesOf(screen.width).right).toBe(sidesOf(0).left);
  });

  it.each([0, 200, screen.width])("fits at its widest when held at %d", (x) => {
    const { left, right } = sidesOf(x, widestOn(screen.width));

    expect(left).toBeGreaterThan(0);
    expect(right).toBeLessThan(screen.width);
  });
});
