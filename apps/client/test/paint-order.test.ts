import { defaultPaint } from "@foyer/shared";
import { describe, expect, it } from "vitest";
import { compose, type Painting } from "../src/design/composition";
import { noiseTile, orderOf, sideOfTile, tile } from "../src/design/paint-order";
import { partsOfCoat } from "../src/design/paint-shaders";
import { watercolour } from "../src/design/tokens";

const { band, dab, open, ticked } = watercolour;
const xmas: Painting = { seed: "xmas", colour: "#A8434A", dark: false };
const goose: Painting = { ...xmas, seed: "goose", dab: open };
const phone = { width: 2 * band.width, height: 2 * band.height, density: 2 };
const corner = { width: 2 * dab.width, height: 2 * dab.height, density: 2 };

describe("orderOf", () => {
  it("tells of every coat, in as many numbers as the shaders read", () => {
    const { coats } = orderOf(xmas, defaultPaint, phone);
    const composed = compose(xmas, defaultPaint, band.width / band.height).coats;
    expect(coats).toHaveLength(composed.length * partsOfCoat.length * 4);
    expect(coats.every(Number.isFinite)).toBe(true);
  });

  it("paints the same on a sharper screen, only finer", () => {
    const sharper = { width: 3 * band.width, height: 3 * band.height, density: 3 };
    const one = orderOf(xmas, defaultPaint, phone);
    const other = orderOf(xmas, defaultPaint, sharper);
    expect(other.coats).toEqual(one.coats);
    expect(other.values.uWide).toBeCloseTo(one.values.uWide);
    expect(other.values.uTall).toBeCloseTo(one.values.uTall);
    expect(other.values.uPixel).toBeLessThan(one.values.uPixel);
  });

  it("covers more paper on a wider view, and as much of it on a taller one", () => {
    const { uWide, uTall } = orderOf(xmas, defaultPaint, phone).values;
    const wider = orderOf(xmas, defaultPaint, { ...phone, width: 3 * phone.width }).values;
    const taller = orderOf(xmas, defaultPaint, { ...phone, height: 3 * phone.height }).values;
    expect(wider.uWide).toBeCloseTo(3 * uWide);
    expect(taller.uTall).toBeCloseTo(uTall);
  });

  it.each([
    ["strength", "uStrength"],
    ["edges", "uWet"],
    ["grain", "uGrain"],
    ["rims", "uRims"],
  ] as const)("paints with more of the household's %s as it goes up", (part, name) => {
    const at = (share: number) =>
      orderOf(xmas, { ...defaultPaint, [part]: share }, phone).values[name];
    expect(at(1)).toBeGreaterThan(at(0.5));
    expect(at(0.5)).toBeGreaterThan(at(0));
  });

  it("paints a ticked item's dab richer", () => {
    const pale = orderOf(goose, defaultPaint, corner).values;
    const rich = orderOf({ ...goose, dab: ticked }, defaultPaint, corner).values;
    expect(rich.uStrength).toBeGreaterThan(pale.uStrength);
  });
});

describe("sideOfTile", () => {
  it("is a whole number of pixels on any screen", () => {
    expect([1, 1.1, 2, 2.625, 3].map(sideOfTile)).toEqual([256, 282, 512, 672, 768]);
  });
});

describe("noiseTile", () => {
  it("is the same each time, so a place looks the same on every device", () => {
    expect(noiseTile()).toEqual(noiseTile());
  });

  it("has four bytes for each place, all over their range", () => {
    const noise = noiseTile();
    expect(noise).toHaveLength(tile * tile * 4);
    expect(new Set(noise).size).toBe(256);
  });
});
