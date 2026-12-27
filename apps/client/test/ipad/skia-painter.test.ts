import { defaultPaint } from "@foyer/shared";
import { describe, expect, it, vi } from "vitest";
import { compose, type Painting } from "../../src/design/composition";
import { SkiaPainter } from "../../src/design/skia-painter";
import { mostCoats } from "../../src/design/skia-shaders";
import { watercolour } from "../../src/design/tokens";
import { pixelsOf, shown } from "./pretend-skia";

const { band, dab, open } = watercolour;
const looks = ["wash", "hills", "corner", "pools", "blooms", "ribbon", "strokes", "drops"] as const;

vi.mock("@shopify/react-native-skia", async () => (await import("./pretend-skia")).skia);

const xmas: Painting = { seed: "xmas", colour: "#A8434A", dark: false };
const density = 0.25;
const across = (width: number, height: number, sharp = density) => ({
  width: Math.ceil(width * sharp),
  height: Math.ceil(height * sharp),
  density: sharp,
});
const phone = across(band.width, band.height);
const widest = 1376;
const painter = new SkiaPainter();

function covered(pixels: Uint8Array, wide: number, within: (x: number, y: number) => boolean) {
  let sum = 0;
  let count = 0;
  for (let at = 0; at < pixels.length / 4; at++) {
    if (!within(at % wide, Math.floor(at / wide))) continue;
    sum += pixels[at * 4 + 3] ?? 0;
    count++;
  }
  return sum / count;
}

describe("paint", () => {
  it("paints the top of a place, and leaves the paper bare where the paint ends", () => {
    const pixels = shown(painter.paint(xmas, defaultPaint, phone), phone);
    const top = covered(pixels, phone.width, (_, y) => y < 10);
    const bottom = covered(pixels, phone.width, (_, y) => y >= phone.height - 1);
    expect(top).toBeGreaterThan(10);
    expect(bottom).toBeLessThan(1);
  });

  it("paints an item's dab in its corner alone", () => {
    const size = across(dab.width, dab.height);
    const goose = { ...xmas, dab: open };
    const pixels = shown(painter.paint(goose, defaultPaint, size), size);
    const corner = covered(pixels, size.width, (x, y) => x < 8 && y < 8);
    const rest = covered(pixels, size.width, (x, y) => x > size.width - 3 && y > size.height - 3);
    expect(corner).toBeGreaterThan(10);
    expect(rest).toBe(0);
  });

  it("paints up to the right end of the widest iPad", () => {
    const size = across(widest, band.height, density / 2);
    const strokes: Painting = { ...xmas, look: "strokes" };
    const pixels = shown(painter.paint(strokes, { ...defaultPaint, blooms: 0 }, size), size);
    const end = covered(pixels, size.width, (x, y) => x > size.width - 10 && y < 5);
    expect(end).toBeGreaterThan(10);
  });

  it("goes on past its width, for a page that grows before it's painted as wide", () => {
    const column = across(band.width / 2, band.height);
    const inColumn = painter.paint({ ...xmas, look: "wash" }, defaultPaint, column);
    const grown = shown(inColumn, phone);
    const past = covered(grown, phone.width, (x, y) => x > column.width && y < 10);
    const within = covered(grown, phone.width, (x, y) => x < column.width && y < 10);
    expect(past / within).toBeGreaterThan(0.5);
  });

  it("has room for all the coats a painting can have on the widest iPad", () => {
    const lively = { ...defaultPaint, variety: 1, blooms: 1 };
    const counts = looks.flatMap((look) =>
      Array.from({ length: 200 }, (_, at) => {
        const painting: Painting = { ...xmas, seed: `place ${at}`, look };
        return compose(painting, lively, widest / band.height).coats.length;
      }),
    );
    expect(Math.max(...counts)).toBeLessThanOrEqual(mostCoats);
  });

  it("paints the same each time, and otherwise while the paint is still wet", () => {
    const once = shown(painter.paint(xmas, defaultPaint, phone), phone);
    const again = shown(painter.paint(xmas, defaultPaint, phone), phone);
    const wet = shown(painter.paint(xmas, defaultPaint, phone, { soaked: 0.3 }), phone);
    expect(again).toEqual(once);
    expect(wet).not.toEqual(once);
  });

  it("leaves the paper bare past its uneven sides", () => {
    const wide = phone.width / density;
    const sides = { left: [40, 40, 0], right: [0, 40, 40] };
    const pixels = shown(
      painter.paint({ ...xmas, look: "wash" }, defaultPaint, phone, { trim: { sides } }),
      phone,
    );
    const within = (x: number, y: number) =>
      covered(pixels, phone.width, (at, down) => {
        const [across, below] = [at / density, down / phone.height];
        return Math.abs(across - x) < 12 && Math.abs(below - y) < 0.1;
      });
    expect(within(15, 0.2)).toBe(0);
    expect(within(wide - 15, 0.45)).toBe(0);
    expect(within(wide - 13, 0.1)).toBeGreaterThan(10);
    expect(within(wide / 2, 0.2)).toBeGreaterThan(10);
  });

  it("shows as much of itself as it's told, from its top to its bottom", () => {
    const wash: Painting = { ...xmas, look: "wash" };
    const shows = { at: [0.1, 0.3, 0.4, 0.5], is: [0, 1, 1, 0] };
    const whole = shown(painter.paint(wash, defaultPaint, phone), phone);
    const faded = shown(painter.paint(wash, defaultPaint, phone, { trim: { shows } }), phone);
    const row = (pixels: Uint8Array, share: number) =>
      covered(pixels, phone.width, (_, y) => y === Math.round(share * phone.height));
    expect(row(faded, 0)).toBe(0);
    expect(row(faded, 0.2) / row(whole, 0.2)).toBeCloseTo(0.5, 0);
    expect(row(faded, 0.35)).toBeCloseTo(row(whole, 0.35), 0);
    expect(row(faded, 0.55)).toBe(0);
  });

  it("lets the page through as it fades", () => {
    const all = () => true;
    const whole = shown(painter.paint(xmas, defaultPaint, phone), phone);
    const faded = shown(painter.paint(xmas, defaultPaint, phone, { opacity: 0.5 }), phone);
    const share = covered(faded, phone.width, all) / covered(whole, phone.width, all);
    expect(share).toBeCloseTo(0.5, 1);
  });

  it("paints as large on a sharper screen", () => {
    const duller = across(band.width, band.height, density / 2);
    const pixels = shown(painter.paint(xmas, defaultPaint, phone), phone);
    const once = shown(painter.paint(xmas, defaultPaint, duller), duller);
    const all = () => true;
    const whole = covered(once, duller.width, all);
    expect(covered(pixels, phone.width, all) / whole).toBeCloseTo(1, 1);
  });
});

describe("grain", () => {
  const side = 256 * density;

  it("draws a tile as large as the paper's", () => {
    const grain = painter.grain(false, density);
    expect([grain.width(), grain.height()]).toEqual([side, side]);
    expect(covered(pixelsOf(grain, side, side), side, () => true)).toBeGreaterThan(1);
  });

  it("draws a tile that goes on where it repeats", () => {
    const wide = 128;
    const pixels = pixelsOf(painter.grain(false, wide / 256), wide, wide);
    const block = 2;
    const apart = (last: number) => {
      const next = (last + 1) % wide;
      const strip = (from: number, top: number) =>
        covered(
          pixels,
          wide,
          (x, y) => x >= from && x < from + block && y >= top && y < top + 2 * block,
        );
      const rows = Array.from({ length: wide / block / 2 }, (_, row) => 2 * block * row);
      const steps = rows.map((top) => Math.abs(strip(last + 1 - block, top) - strip(next, top)));
      return steps.reduce((sum, step) => sum + step, 0) / rows.length;
    };
    const inside = [15, 39, 63, 87, 111].map(apart);
    const usual = inside.reduce((sum, step) => sum + step, 0) / inside.length;
    expect(apart(wide - 1)).toBeLessThan(1.3 * usual);
  });

  it("draws light grain on dark paper", () => {
    const brightness = (isDark: boolean) => {
      const pixels = pixelsOf(painter.grain(isDark, density), side, side);
      const red = pixels.filter((_, at) => at % 4 === 0).reduce((sum, value) => sum + value, 0);
      return red / covered(pixels, side, () => true);
    };
    expect(brightness(true)).toBeGreaterThan(brightness(false));
  });
});
