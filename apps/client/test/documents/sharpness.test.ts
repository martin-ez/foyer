import { describe, expect, it } from "vitest";
import { Sharpness } from "../../src/documents/design/sharpness";

const pixels = 800_000;
const moving = { page: 10, gpu: 30 };

describe("Sharpness", () => {
  it("paints as sharply as the screen until it knows better, and while painting is fast", () => {
    const sharpness = new Sharpness();
    expect(sharpness.within(moving, pixels)).toBe(1);
    sharpness.learn(pixels, { page: 3, gpu: 0 });
    expect(sharpness.within(moving, pixels)).toBe(1);
  });

  it("stays sharp when the GPU takes a while but the page is hardly held up", () => {
    const sharpness = new Sharpness();
    sharpness.learn(pixels, { page: 1, gpu: 22 });
    expect(sharpness.within(moving, pixels)).toBe(1);
  });

  it.each(["page", "gpu"] as const)(
    "paints less sharply the longer the %s takes and the less time there is, down to a limit",
    (part) => {
      const sharpness = new Sharpness();
      sharpness.learn(pixels, { page: 0, gpu: 0, [part]: 200 });
      const within = (time: number, many = pixels) =>
        sharpness.within({ page: 1000, gpu: 1000, [part]: time }, many);
      expect(within(10)).toBeGreaterThan(0);
      expect(within(120)).toBeGreaterThan(within(10));
      expect(within(120)).toBeLessThan(1);
      expect(within(120, pixels / 4)).toBe(1);
      expect(within(0.001)).toBe(within(5));
    },
  );

  it("forgives one slow time, and comes to believe several", () => {
    const sharpness = new Sharpness();
    const learn = (page: number) => sharpness.learn(pixels, { page, gpu: 0 });
    learn(2);
    learn(20);
    expect(sharpness.within(moving, pixels)).toBe(1);
    for (let time = 0; time < 10; time++) learn(40);
    expect(sharpness.within(moving, pixels)).toBeLessThan(1);
    learn(2);
    expect(sharpness.within(moving, pixels)).toBe(1);
  });
});
