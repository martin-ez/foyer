import { createRequire } from "node:module";
import { defaultPaint } from "@foyer/shared";
import type { SkImage, SkPicture } from "@shopify/react-native-skia";
import { describe, expect, it, vi } from "vitest";
import { compose, type Painting } from "../../src/design/composition";
import type { PaintedSize } from "../../src/design/paint-order";
import { SkiaPainter } from "../../src/design/skia-painter";
import { mostCoats } from "../../src/design/skia-shaders";
import { watercolour } from "../../src/design/tokens";

const { band, dab, open } = watercolour;
const looks = ["wash", "hills", "corner", "pools", "blooms", "ribbon", "strokes", "drops"] as const;

vi.mock("@shopify/react-native-skia", async () => {
  const inPackage = createRequire(import.meta.url);
  const skia = createRequire(inPackage.resolve("@shopify/react-native-skia/package.json"));
  const canvasKit = await skia("canvaskit-wasm/bin/full/canvaskit")();
  const { JsiSkApi } = skia("./lib/commonjs/skia/web/JsiSkia");
  return { ...skia("./lib/commonjs/skia/types"), Skia: JsiSkApi(canvasKit) };
});

const { AlphaType, ColorType, Skia } = await import("@shopify/react-native-skia");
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

function pixelsOf(image: SkImage, width: number, height: number): Uint8Array {
  const told = { width, height, alphaType: AlphaType.Premul, colorType: ColorType.RGBA_8888 };
  return Uint8Array.from(image.readPixels(0, 0, told) ?? []);
}

function shown(picture: SkPicture, { width, height, density }: PaintedSize): Uint8Array {
  const surface = Skia.Surface.Make(width, height);
  if (!surface) throw new Error("There's nothing to draw on.");
  const canvas = surface.getCanvas();
  canvas.scale(density, density);
  canvas.drawPicture(picture);
  return pixelsOf(surface.makeImageSnapshot(), width, height);
}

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
    const size = across(widest, band.height);
    const strokes: Painting = { ...xmas, look: "strokes" };
    const pixels = shown(painter.paint(strokes, { ...defaultPaint, blooms: 0 }, size), size);
    const end = covered(pixels, size.width, (x, y) => x > size.width - 20 && y < 10);
    expect(end).toBeGreaterThan(10);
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

  it("lets the page through as it fades", () => {
    const all = () => true;
    const whole = shown(painter.paint(xmas, defaultPaint, phone), phone);
    const faded = shown(painter.paint(xmas, defaultPaint, phone, { opacity: 0.5 }), phone);
    const share = covered(faded, phone.width, all) / covered(whole, phone.width, all);
    expect(share).toBeCloseTo(0.5, 1);
  });

  it("paints as large on a sharper screen", () => {
    const sharper = across(band.width, band.height, 2 * density);
    const pixels = shown(painter.paint(xmas, defaultPaint, sharper), sharper);
    const once = shown(painter.paint(xmas, defaultPaint, phone), phone);
    const all = () => true;
    const whole = covered(once, phone.width, all);
    expect(covered(pixels, sharper.width, all) / whole).toBeCloseTo(1, 1);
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
    const pixels = pixelsOf(painter.grain(false, 1), 256, 256);
    const block = 4;
    const apart = (last: number) => {
      const next = (last + 1) % 256;
      const strip = (from: number, top: number) =>
        covered(
          pixels,
          256,
          (x, y) => x >= from && x < from + block && y >= top && y < top + 2 * block,
        );
      const rows = Array.from({ length: 256 / block / 2 }, (_, row) => 2 * block * row);
      const steps = rows.map((top) => Math.abs(strip(last + 1 - block, top) - strip(next, top)));
      return steps.reduce((sum, step) => sum + step, 0) / rows.length;
    };
    const inside = [31, 79, 127, 175, 223].map(apart);
    const usual = inside.reduce((sum, step) => sum + step, 0) / inside.length;
    expect(apart(255)).toBeLessThan(1.3 * usual);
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
