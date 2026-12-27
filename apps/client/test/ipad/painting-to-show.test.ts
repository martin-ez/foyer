import { defaultPaint } from "@foyer/shared";
import { describe, expect, it } from "vitest";
import type { Painting } from "../../src/design/composition";
import { paintingToShow } from "../../src/design/painting-to-show";

const xmas: Painting = { seed: "xmas", colour: "#A8434A", dark: false };
const band = { width: 834, height: 190 };

describe("paintingToShow", () => {
  it("covers a view that ends between two pixels", () => {
    const { width, height } = paintingToShow(xmas, defaultPaint, { width: 400.3, height: 190 }, 2);
    expect([width, height]).toEqual([801, 380]);
  });

  it("is the same painting each time it's asked for", () => {
    const once = paintingToShow(xmas, defaultPaint, band, 2);
    expect(paintingToShow({ ...xmas }, { ...defaultPaint }, { ...band }, 2)).toEqual(once);
  });

  it("stays the same place, painted another way, when it's mixed another way", () => {
    const before = paintingToShow(xmas, defaultPaint, band, 2);
    const after = paintingToShow(xmas, { ...defaultPaint, grain: 1 }, band, 2);
    expect(after.place).toBe(before.place);
    expect(after.key).not.toBe(before.key);
  });

  it.each([
    ["another seed", { ...xmas, seed: "garden" }, band],
    ["another colour", { ...xmas, colour: "#4A7A50" }, band],
    ["the dark", { ...xmas, dark: true }, band],
    ["another size", xmas, { ...band, width: 1194 }],
  ])("is another place in %s", (_, painting, size) => {
    const before = paintingToShow(xmas, defaultPaint, band, 2);
    const after = paintingToShow(painting, defaultPaint, size, 2);
    expect(after.place).not.toBe(before.place);
    expect(after.key).not.toBe(before.key);
  });
});
