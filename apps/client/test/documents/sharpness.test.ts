import { describe, expect, it } from "vitest";
import { Sharpness } from "../../src/documents/design/sharpness";

const pixels = 800_000;

describe("Sharpness", () => {
  it("paints as sharply as the screen until it knows better, and while painting is fast", () => {
    const sharpness = new Sharpness();
    expect(sharpness.within(10, pixels)).toBe(1);
    sharpness.learn(pixels, 3);
    expect(sharpness.within(10, pixels)).toBe(1);
  });

  it("paints less sharply the longer it takes and the less time there is, down to a limit", () => {
    const sharpness = new Sharpness();
    sharpness.learn(pixels, 200);
    const [moving, still] = [sharpness.within(10, pixels), sharpness.within(120, pixels)];
    expect(moving).toBeGreaterThan(0);
    expect(still).toBeGreaterThan(moving);
    expect(still).toBeLessThan(1);
    expect(sharpness.within(120, pixels / 4)).toBe(1);
    expect(sharpness.within(0.001, pixels)).toBe(moving);
  });

  it("forgives one slow time, and comes to believe several", () => {
    const sharpness = new Sharpness();
    sharpness.learn(pixels, 2);
    sharpness.learn(pixels, 20);
    expect(sharpness.within(10, pixels)).toBe(1);
    for (let time = 0; time < 10; time++) sharpness.learn(pixels, 40);
    expect(sharpness.within(10, pixels)).toBeLessThan(1);
    sharpness.learn(pixels, 2);
    expect(sharpness.within(10, pixels)).toBe(1);
  });
});
