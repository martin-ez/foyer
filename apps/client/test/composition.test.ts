import type { PaintValue } from "@foyer/shared";
import { describe, expect, it } from "vitest";
import { type Coat, compose, lookFor, type Painting } from "../src/design/composition";
import { watercolour } from "../src/design/tokens";

const { open, ticked } = watercolour;
const mix: PaintValue = {
  strength: 0.35,
  edges: 0.4,
  colours: 0.4,
  variety: 1,
  shuffle: 0,
  grain: 0.5,
  rims: 0.5,
  blooms: 0.5,
};
const xmas: Painting = { seed: "xmas", colour: "#A8434A", dark: false };
const looks = ["wash", "hills", "corner", "pools", "blooms", "ribbon", "strokes", "drops"] as const;
const phone = 2;
const desktop = 7;
const seeds = Array.from({ length: 40 }, (_, at) => `place ${at}`);

describe("compose", () => {
  it("paints the same seed the same way every time", () => {
    expect(compose(xmas, mix, phone)).toEqual(compose(xmas, mix, phone));
  });

  it("paints every seed its own way, and all of them another way once shuffled", () => {
    const { coats } = compose(xmas, mix, phone);
    expect(compose({ ...xmas, seed: "garden" }, mix, phone).coats).not.toEqual(coats);
    expect(compose(xmas, { ...mix, shuffle: 1 }, phone).coats).not.toEqual(coats);
  });

  it("goes on from what a narrower paper shows on a wider one", () => {
    const strokes: Painting = { ...xmas, look: "strokes" };
    const calm = { ...mix, blooms: 0 };
    const narrow = compose(strokes, calm, phone).coats.filter(isStroke);
    const wide = compose(strokes, calm, desktop).coats.filter(isStroke);
    expect(wide.slice(0, narrow.length)).toEqual(narrow);
    expect(wide.length).toBeGreaterThan(2 * narrow.length);
  });

  it("covers wide paper up to its right end, whatever the look", () => {
    for (const look of ["pools", "strokes", "drops", "corner"] as const) {
      const { coats } = compose({ ...xmas, look }, mix, desktop);
      const farthest = Math.max(...coats.map(({ shape }) => ("x" in shape ? shape.x : 0)));
      expect(farthest).toBeGreaterThan(desktop - 1);
    }
  });

  it("paints the way it's told to, whatever the seed would choose", () => {
    const calm = { ...mix, variety: 0 };
    const chosen = compose(xmas, calm, phone);
    expect(compose({ ...xmas, look: "wash" }, calm, phone)).toEqual(chosen);
    expect(compose({ ...xmas, look: "blooms" }, calm, phone)).not.toEqual(chosen);
  });

  it.each(looks)(
    "lets water push paint in %s back more often the more blooms there are",
    (look) => {
      const lifted = (blooms: number) =>
        seeds.flatMap((seed) =>
          compose({ ...xmas, seed, look }, { ...mix, blooms }, desktop).coats.filter(
            ({ lifts }) => lifts,
          ),
        ).length;
      expect(lifted(0)).toBe(0);
      expect(lifted(0.5)).toBeGreaterThan(0);
      expect(lifted(1)).toBeGreaterThan(lifted(0.5));
    },
  );

  it("keeps an item's dab in the corner, and no bigger once it's ticked", () => {
    for (const seed of seeds) {
      const before = compose({ ...xmas, seed, dab: open }, mix, phone).coats;
      const after = compose({ ...xmas, seed, dab: ticked }, mix, phone).coats;
      expect(farthestAcross(before)).toBeLessThan(phone);
      expect(farthestAcross(after)).toBeLessThan(farthestAcross(before));
    }
  });

  it("paints a ticked item's dab lower in the open one, where a screen's edge hides less of it", () => {
    for (const seed of seeds) {
      const before = compose({ ...xmas, seed, dab: open }, mix, phone).coats.map(upAndDown);
      const after = compose({ ...xmas, seed, dab: ticked }, mix, phone).coats.map(upAndDown);
      expect(after).toHaveLength(before.length);
      for (const [at, { top, middle, bottom }] of after.entries()) {
        const blot = before[at];
        expect(top).toBeGreaterThan(blot?.top ?? Number.NaN);
        expect(middle).toBeGreaterThan(blot?.middle ?? Number.NaN);
        expect(bottom).toBeCloseTo(blot?.bottom ?? Number.NaN);
      }
    }
  });

  it("fades the edge of an item's dab as far as it's told to", () => {
    for (const soft of [-0.1, 0.2]) {
      const { coats } = compose({ ...xmas, dab: { ...open, soft } }, mix, phone);
      expect(new Set(coats.map((coat) => coat.soft))).toEqual(new Set([soft]));
    }
  });
});

describe("lookFor", () => {
  it("paints every place in washes without variety, and in many ways with it", () => {
    expect(new Set(seeds.map((seed) => lookFor(seed, 0)))).toEqual(new Set(["wash"]));
    expect(new Set(seeds.map((seed) => lookFor(seed, 1))).size).toBeGreaterThan(5);
  });
});

function isStroke({ shape }: Coat): boolean {
  return shape.kind === "stroke";
}

function farthestAcross(coats: Coat[]): number {
  return Math.max(...coats.map(({ shape }) => (shape.kind === "oval" ? shape.x + shape.wide : 0)));
}

function upAndDown({ shape }: Coat): { top: number; middle: number; bottom: number } {
  if (shape.kind !== "oval") throw new Error("A dab is made of ovals.");
  const { y, tall } = shape;
  return { top: y - tall, middle: y, bottom: y + tall };
}
