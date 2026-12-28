import type { PaintValue } from "@foyer/shared";
import { type Coat, compose, type Painting } from "./composition";
import type { valueNames } from "./paint-shaders";
import { randomFrom } from "./random";
import { watercolour } from "./tokens";

/** How large a painting is, in the screen's pixels, and how many of them a point of the page takes. */
export type PaintedSize = { width: number; height: number; density: number };

/** Everything a GPU has to know to paint one painting: a few numbers for all of it, and those of
 *  each of its coats, one after the other. */
export type PaintOrder = {
  values: Record<(typeof valueNames)[number], number>;
  coats: number[];
};

/** How many points of the page the paper's grain goes on before it repeats, and how many numbers
 *  the noise has each way. */
export const tile = 256;

const { band, dab: dabs } = watercolour;
const kinds = { hill: 0, oval: 1, ribbon: 2, stroke: 3 };

/** What to tell the GPU for it to paint `painting`. */
export function orderOf(
  painting: Painting,
  mix: PaintValue,
  { width, height, density }: PaintedSize,
): PaintOrder {
  const { dab, dark } = painting;
  const unit = (height * band.height) / (dab ? dabs : band).height;
  const wide = width / unit;
  const { coats, reach, rough } = compose(painting, mix, wide);
  return {
    values: {
      uWide: wide,
      uTall: height / unit,
      uPixel: 1 / unit,
      uWet: mix.edges,
      uRims: 2 * mix.rims,
      uRough: rough,
      uReach: reach,
      uStrength: thicknessOf(mix.strength) * (dab?.boost ?? 1),
      uGrain: 1.5 * mix.grain * (dark ? 0.45 : 1),
      uIsDab: Number(dab !== undefined),
      uIsDark: Number(dark),
      uPoint: 1 / density,
      uRows: height,
    },
    coats: coats.flatMap(numbersOf),
  };
}

/** How thick paint is laid, for a `strength` from 0 to 1. */
export function thicknessOf(strength: number): number {
  return 0.22 + 0.9 * strength;
}

/** How many pixels wide and tall the tile of the paper is, with `density` of them for each point. */
export function sideOfTile(density: number): number {
  return Math.round(tile * density);
}

/** The random numbers all the noise in the paint comes from, four bytes for each place in a tile. */
export function noiseTile(): Uint8Array<ArrayBuffer> {
  const random = randomFrom("noise");
  const noise = new Uint32Array(tile * tile);
  for (let place = 0; place < noise.length; place++) noise[place] = random() * 2 ** 32;
  return new Uint8Array(noise.buffer);
}

function numbersOf({ shape, pigments: [one, other], ...coat }: Coat): number[] {
  const { strength, edge, size, lifts, soft, wetter, offset, within } = coat;
  const kind = [kinds[shape.kind], strength, edge, lifts ? -size : size];
  return [
    ...kind,
    ...numbersOfShape(shape),
    ...one,
    soft,
    ...other,
    wetter,
    ...offset,
    0,
    0,
    ...within,
  ];
}

function numbersOfShape(shape: Coat["shape"]): number[] {
  switch (shape.kind) {
    case "hill":
      return [shape.bottom, shape.lean, shape.tall, shape.often, shape.phase, 0, 0, 0];
    case "oval":
      return [shape.x, shape.y, shape.wide, shape.tall, shape.deep, shape.lean, 0, 0];
    case "ribbon":
      return [shape.down, shape.tall, shape.often, shape.phase, shape.thick, 0, 0, 0];
    case "stroke":
      return [shape.x, shape.half, shape.lean, shape.bottom, 0, 0, 0, 0];
  }
}
