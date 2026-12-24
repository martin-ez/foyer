import type { PaintValue } from "@foyer/shared/documents";
import { hslOf, type Rgb, rgbFrom } from "./hues";
import { randomFrom } from "./random";
import { watercolour } from "./tokens";

/** What to paint: the seed that decides its shapes, and the colour it's mixed from, as `#RRGGBB`. A
 *  `dab` is one soft blot in the corner, `boost` times as strong, and `core` smaller all around. */
export type Painting = {
  seed: string;
  colour: string;
  dark: boolean;
  dab?: { boost: number; core: number };
  /** The way it's painted, in place of the one the seed decides. */
  look?: Look;
};

/** How a watercolour is mixed: the household's paint, with how much of it settles in the paper, how
 *  dark its edges dry and how often water pushes it back, each from 0 to 1. */
export type Mix = PaintValue & { grain: number; rims: number; blooms: number };

/** What a coat of paint covers. All of it is in units of a place's paint, which is one unit tall. */
export type Shape =
  | { kind: "hill"; bottom: number; lean: number; tall: number; often: number; phase: number }
  | { kind: "oval"; x: number; y: number; wide: number; tall: number; deep: number; lean: number }
  | { kind: "ribbon"; down: number; tall: number; often: number; phase: number; thick: number }
  | { kind: "stroke"; x: number; half: number; lean: number; bottom: number };

/** One coat of paint, or one bloom, where water `lifts` the paint under it. */
export type Coat = {
  shape: Shape;
  lifts: boolean;
  strength: number;
  /** The light each of its two pigments takes: how much red, green and blue. */
  pigments: readonly [Rgb, Rgb];
  /** How dark its edge dries. */
  edge: number;
  /** How far noise bends its shape. */
  size: number;
  /** How far its edge fades where the paper is wet. */
  soft: number;
  /** How much wetter than the others' its paper is. */
  wetter: number;
  /** Where in the noise it lies, so that no two coats bend alike. */
  offset: readonly [x: number, y: number];
  /** The part of the painting it can reach. */
  within: readonly [left: number, top: number, right: number, bottom: number];
};

/** Everything that's painted, from the first coat to the last, how far down it `reach`es, and how
 *  `rough` its shapes are. */
export type Composition = { coats: Coat[]; reach: number; rough: number };

/** A way of painting, such as in washes or in drops. */
export type Look = keyof typeof looks;

type Random = () => number;

type Ink = readonly [Rgb, Rgb];

type Brush = {
  random: Random;
  seed: string;
  width: number;
  mix: Mix;
  ink: (shareOfRange?: number, random?: Random) => Ink;
  add: (coat: {
    shape: Shape;
    lifts?: boolean;
    strength?: number;
    pigments: Ink;
    edge?: number;
    size?: number;
    soft?: number;
    random?: Random;
  }) => void;
  /** Goes from the left to past the right end in steps of `apart`, each with a chance of its own,
   *  so that a wider painting goes on from a narrower one. */
  along: (name: string, apart: number, make: (random: Random, step: number) => void) => void;
};

const furthest = 99;

/** Decides what's painted on paper `width` units wide. The same painting and mix always give the
 *  same coats, and wider paper shows more of them. */
export function compose(painting: Painting, mix: Mix, width: number): Composition {
  const { dab: isDab, colour } = painting;
  const seed = `${painting.seed}~${mix.shuffle}`;
  const random = randomFrom(`${seed}p`);
  const lively = 0.6 * mix.variety;
  const reach = isDab ? 1 : 1 + (randomFrom(`${seed}reach`)() - 0.55) * lively;
  const rough = isDab ? 1 : 0.55 + 0.75 * mix.variety;
  const coats: Coat[] = [];
  const brush: Brush = {
    random,
    seed,
    width,
    mix,
    ink: inksAround(colour, isDab ? mix.colours * 0.35 : mix.colours, random),
    add: ({ lifts = false, random: own = random, ...coat }) => {
      const size = coat.size ?? 1;
      coats.push({
        strength: 0,
        edge: 1,
        soft: 0,
        ...coat,
        size,
        lifts,
        wetter: (own() - 0.5) * 0.7,
        offset: [own() * 60, own() * 60],
        within: around(coat.shape, size * rough, reach),
      });
    },
    along: (name, apart, make) => {
      for (let step = 0; step * apart < width + apart; step++) {
        make(randomFrom(`${seed}${name}${step}`), step);
      }
    },
  };
  if (isDab) {
    dab(brush, isDab.core);
  } else {
    const look = painting.look ?? lookFor(seed, mix.variety);
    looks[look](brush);
    spatter(brush);
    if (look !== "blooms") blooms(brush);
  }
  return { coats, reach, rough };
}

const looks = {
  wash: ({ random, ink, add }: Brush) => {
    const bottom = 0.6 + random() * 0.25;
    const slope = () => ({
      lean: (random() - 0.5) * 0.05,
      tall: 0.05 + random() * 0.07,
      often: 0.7 + random() * 0.7,
      phase: random() * 9,
    });
    const lay = (up: number, strength: number, share: number, rest: object) =>
      add({
        shape: { kind: "hill", bottom: bottom - up, ...slope() },
        strength,
        pigments: ink(share),
        ...rest,
      });
    lay(0, 0.3, 0.1, { edge: 0.4, size: 1.1, soft: 0.3 });
    lay(0.25, 0.26, 0.7, { edge: 0.5, size: 1.3, soft: 0.22 });
    lay(0.48, 0.22, 0.4, { edge: 0.5, size: 1.5, soft: 0.2 });
  },
  hills: ({ random, ink, add }: Brush) => {
    const count = 3 + Math.floor(random() * 2);
    for (let i = 0; i < count; i++) {
      add({
        shape: {
          kind: "hill",
          bottom: 0.92 - i * 0.2,
          lean: 0,
          tall: 0.1 + random() * 0.1,
          often: 1.1 + random() * 1.4,
          phase: random() * 9,
        },
        strength: 0.21,
        pigments: ink(i / count),
        edge: 1.2,
        size: 0.45,
      });
    }
  },
  corner: ({ random, width, ink, add }: Brush) => {
    const isLeft = random() < 0.5;
    const near = isLeft ? 0 : width;
    const isWide = width > 3;
    const corners = [
      { side: near, share: isWide ? 1.15 : 1 },
      { side: width - near, share: 0.75 },
    ];
    for (const { side, share } of isWide ? corners : corners.slice(0, 1)) {
      for (let i = 0; i < 4; i++) {
        const radius = (1.7 - i * 0.36 + random() * 0.2) * share;
        const tall = radius * 0.62;
        add({
          shape: {
            kind: "oval",
            x: side + (random() - 0.5) * 0.4,
            y: -0.15,
            wide: radius * 1.5,
            tall,
            deep: tall,
            lean: 0,
          },
          strength: 0.19,
          pigments: ink(i / 4),
          edge: 0.8,
          size: 0.9,
          soft: random() * 0.12,
        });
      }
    }
  },
  pools: ({ ink, add, along }: Brush) =>
    along("pool", 0.42, (random, step) => {
      const x = (step + random()) * 0.42;
      const radius = 0.45 + random() * 0.55;
      const tall = (0.6 + random() * 0.5) * radius;
      const y = random() * 0.35 - 0.1;
      add({
        shape: {
          kind: "oval",
          x,
          y,
          wide: radius * 1.35,
          tall,
          deep: Math.min(radius, tall),
          lean: 0,
        },
        strength: 0.15 + random() * 0.1,
        pigments: ink(undefined, random),
        edge: 0.9,
        soft: random() < 0.4 ? 0.22 : 0,
        random,
      });
    }),
  blooms: ({ random, seed, mix, ink, add, along }: Brush) => {
    const lay = (bottom: number, tall: number, often: number) =>
      ({ kind: "hill", bottom, lean: 0, tall, often, phase: random() * 9 }) as const;
    add({
      shape: lay(0.95, 0.05, 0.8),
      strength: 0.36,
      pigments: ink(0.1),
      edge: 0.2,
      soft: 0.45,
    });
    add({
      shape: lay(0.5, 0.08, 1.1),
      strength: 0.18,
      pigments: ink(0.6),
      edge: 0.2,
      size: 1.2,
      soft: 0.3,
    });
    along("bloom", 0.95, (own, step) => {
      const x = (step + own()) * 0.95;
      const y = 0.05 + own() * 0.4;
      const needs = randomFrom(`${seed}${step}needs`)() * 0.85;
      const radius = (0.18 + own() * 0.26) * grown(2 * mix.blooms - needs, 0.15);
      if (radius === 0) return;
      add({
        shape: circle(x, y, radius),
        lifts: true,
        pigments: ink(undefined, own),
        edge: 1.5,
        size: 0.75,
        random: own,
      });
    });
  },
  ribbon: ({ random, ink, add }: Brush) => {
    const count = 2 + Math.floor(random() * 2);
    for (let i = 0; i < count; i++) {
      add({
        shape: {
          kind: "ribbon",
          down: 0.12 + i * 0.27 + random() * 0.08,
          tall: 0.08 + random() * 0.12,
          often: 0.7 + random() * 0.8,
          phase: random() * 9,
          thick: 0.09 + random() * 0.09,
        },
        strength: 0.42,
        pigments: ink(i / count),
        edge: 1.1,
        size: 0.5,
      });
    }
    add({
      shape: { kind: "hill", bottom: 0.6, lean: 0, tall: 0, often: 0, phase: 0 },
      strength: 0.1,
      pigments: ink(0.2),
      edge: 0,
      soft: 0.35,
    });
  },
  strokes: ({ random, ink, add, along }: Brush) => {
    const lean = (random() - 0.5) * 0.9;
    const wide = 1 / (2.6 + random() * 1.6);
    along("stroke", wide, (own, step) => {
      own();
      const x = (step + 0.5 + (own() - 0.5) * 0.5) * wide;
      const half = wide * (0.44 + own() * 0.24);
      add({
        shape: { kind: "stroke", x, half, lean, bottom: 0.45 + own() * 0.42 },
        strength: 0.27,
        pigments: ink(undefined, own),
        edge: 0.8,
        size: 0.4,
        soft: 0.05,
        random: own,
      });
    });
  },
  drops: ({ random, ink, add, along }: Brush) => {
    add({
      shape: { kind: "hill", bottom: 0.7, lean: 0, tall: 0.05, often: 1.2, phase: random() * 9 },
      strength: 0.2,
      pigments: ink(0.1),
      edge: 0.2,
      soft: 0.4,
    });
    along("drop", 0.2, (own, step) => {
      const x = (step + own()) * 0.2;
      const low = own();
      const radius = 0.025 + own() ** 2 * 0.24;
      add({
        shape: circle(x, 0.02 + low * low * 0.8, radius),
        strength: 0.17,
        pigments: ink(undefined, own),
        size: Math.min(0.5, radius * 2.4),
        random: own,
      });
    });
  },
};

const lookNames = Object.keys(looks) as Look[];

/** The way `seed` is painted, which differs more from others' the more `variety` there is. */
export function lookFor(seed: string, variety: number): Look {
  const count = 1 + Math.round(variety * (lookNames.length - 1));
  const at = Math.floor(randomFrom(seed)() ** (1 / (1 + variety)) * count);
  return lookNames[at] ?? "wash";
}

function dab({ random, ink, add }: Brush, core: number) {
  const count = 2 + Math.floor(random() * 2);
  const wide = 0.9 + random() * 0.75;
  const tall = 0.8 + random() * 0.35;
  const lean = (random() - 0.5) * 0.7 * 0.35;
  for (let i = 0; i < count; i++) {
    const deep = ((0.72 - i * 0.12) * (0.88 + random() * 0.24) - core) * 0.68;
    const x = (i ? random() * 0.5 * wide : 0.08) * 0.68;
    const y = (i ? (random() - 0.35) * 0.35 : -0.04) * 0.68;
    add({
      shape: { kind: "oval", x, y, wide: deep * wide, tall: deep * tall, deep, lean },
      strength: 0.38,
      pigments: ink(0),
      edge: 0,
      size: 0.55,
    });
  }
}

const phone = watercolour.band.width / watercolour.band.height;

function spatter({ random, width, mix, ink, add }: Brush) {
  if (random() >= mix.variety * 0.45) return;
  const middle = random() * Math.min(width, phone);
  const count = 5 + Math.floor(random() * 6);
  for (let i = 0; i < count; i++) {
    const x = middle + (random() - 0.5) * 1.1;
    const y = 0.15 + random() * 0.6;
    const radius = 0.012 + random() ** 3 * 0.09;
    add({
      shape: circle(x, y, radius),
      strength: 0.2,
      pigments: ink(),
      size: 0.16,
    });
  }
}

function blooms({ mix, ink, add, along }: Brush) {
  const water = 0.85 * mix.blooms ** 2.7;
  along("lift", phone / 3, (random, step) => {
    const needs = random();
    const x = ((step + random()) * phone) / 3;
    const y = 0.1 + random() * 0.35;
    const radius = (0.12 + random() * 0.16) * grown(water - needs, 0.05);
    if (radius === 0) return;
    add({
      shape: circle(x, y, radius),
      lifts: true,
      pigments: ink(undefined, random),
      size: 0.6,
      random,
    });
  });
}

function grown(past: number, over: number): number {
  const share = Math.max(0, Math.min(1, past / over));
  return share * (2 - share);
}

function circle(x: number, y: number, radius: number): Shape {
  return { kind: "oval", x, y, wide: radius, tall: radius, deep: radius, lean: 0 };
}

function around(shape: Shape, bend: number, reach: number): Coat["within"] {
  const past = 0.54 * bend + 0.03;
  switch (shape.kind) {
    case "hill": {
      const { bottom, lean, tall, often } = shape;
      const down = bottom + 1.4 * tall + past * (1 + 2 * tall * often);
      return lean === 0 ? [0, 0, furthest, down * reach] : [0, 0, furthest, furthest];
    }
    case "oval": {
      const { x, y, wide, tall } = shape;
      const top = (y - tall - past) * reach;
      return [x - wide - past, top, x + wide + past, (y + tall + past) * reach];
    }
    case "ribbon": {
      const { down, tall, often, thick } = shape;
      const half = tall + 1.5 * thick + past * (1 + 2 * tall * often);
      return [0, (down - half) * reach, furthest, (down + half) * reach];
    }
    case "stroke": {
      const { x, half, lean, bottom } = shape;
      const aside = half + past + Math.abs(lean) * (bottom + past);
      return [x - aside, 0, x + aside, (bottom + past) * reach];
    }
  }
}

const densest = 1.22;

function inksAround(colour: string, range: number, random: Random): Brush["ink"] {
  const [hue, saturation, lightness] = hslOf(colour);
  const lean = random() < 0.5 ? -1 : 1;
  const taken = (at: number, rich: number, light: number): Rgb => {
    const [red, green, blue] = rgbFrom(at, rich, light);
    return [densest * (1 - red), densest * (1 - green), densest * (1 - blue)];
  };
  return (share, own = random) => {
    const along = share ?? own();
    const wander = range * (6 + 44 * along) * (own() < 0.8 ? lean : -lean);
    const rich = Math.min(1, saturation * (0.95 + 0.25 * own()));
    const light = Math.min(0.72, lightness + (own() - 0.35) * 0.2);
    const further = wander + range * lean * (12 + 26 * own());
    return [
      taken(hue + wander, rich, light),
      taken(hue + further, Math.min(1, rich * 1.08), Math.min(0.74, light + 0.03)),
    ];
  };
}
