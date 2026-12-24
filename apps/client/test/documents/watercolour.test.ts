import { defaultPaint } from "@foyer/shared/documents";
import { describe, expect, it } from "vitest";
import { watercolour } from "../../src/documents/design/tokens";
import {
  colourAlong,
  type Painting,
  type Picture,
  paint,
} from "../../src/documents/design/watercolour";

const { band, dab, open, ticked } = watercolour;
const mix = { ...defaultPaint, strength: 0.35, edges: 0.4, colours: 0.4, variety: 1, shuffle: 0 };
const xmas: Painting = { ...band, seed: "xmas", colour: "#A8434A", dark: false };
const item: Painting = { ...dab, seed: "goose", colour: "#A8434A", dark: false, dab: open };

describe("paint", () => {
  it("paints the same seed the same way every time", () => {
    expect(paint(xmas, mix)).toEqual(paint(xmas, mix));
  });

  it("paints every seed its own way", () => {
    expect(paint(xmas, mix).data).not.toEqual(paint({ ...xmas, seed: "garden" }, mix).data);
  });

  it("fades out before the bottom of a place's band", () => {
    const { width, data } = paint(xmas, mix);
    const lastRow = data.slice(-width * 4).filter((_, index) => index % 4 === 3);
    expect(Math.max(...lastRow)).toBeLessThan(12);
  });

  it("keeps an item's paint in the corner, and makes it richer but no bigger when ticked", () => {
    const before = paint(item, mix);
    const after = paint({ ...item, dab: ticked }, mix);
    expect(strengthOf(after)).toBeGreaterThan(strengthOf(before));
    expect(visibleWidthOf(after)).toBeLessThanOrEqual(visibleWidthOf(before));
    expect(visibleWidthOf(before)).toBeLessThan(before.width);
  });

  it("paints the way it's told to, whatever the seed would choose", () => {
    const calm = { ...mix, variety: 0 };
    const chosen = paint(xmas, calm);
    expect(paint({ ...xmas, look: "wash" }, calm)).toEqual(chosen);
    expect(paint({ ...xmas, look: "blooms" }, calm)).not.toEqual(chosen);
  });
});

describe("colourAlong", () => {
  const clear = [0, 0, 0, 0];
  const red = [255, 0, 0, 255];
  const halfBlack = [0, 0, 0, 128];
  const picture = {
    width: 2,
    height: 4,
    data: new Uint8ClampedArray([clear, clear, red, red, red, clear, halfBlack, halfBlack].flat()),
  };

  it("is the paper's where nothing is painted", () => {
    expect(colourAlong(picture, 0, "#FBF8F1")).toBe("#fbf8f1");
  });

  it("is the average of the row that far down", () => {
    expect(colourAlong(picture, 0.25, "#FFFFFF")).toBe("#ff0000");
    expect(colourAlong(picture, 0.5, "#FFFFFF")).toBe("#ff8080");
  });

  it("lets the paper through thin paint, down to the last row", () => {
    expect(colourAlong(picture, 1, "#FFFFFF")).toBe("#7f7f7f");
  });
});

function strengthOf({ data }: Picture): number {
  return Math.max(...data.filter((_, index) => index % 4 === 3));
}

function visibleWidthOf({ width, data }: Picture): number {
  let reach = 0;
  for (let pixel = 0; pixel < data.length / 4; pixel++) {
    if ((data[pixel * 4 + 3] ?? 0) > 6) reach = Math.max(reach, pixel % width);
  }
  return reach;
}
