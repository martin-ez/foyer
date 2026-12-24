/** How a watercolour is mixed, each from 0 to 1: how strong its paint is, how wet the paper, how
 *  far its colours wander and how much its shapes differ. `shuffle`, a whole number, paints every
 *  seed again another way. */
export type Mix = {
  strength: number;
  wet: number;
  range: number;
  variety: number;
  shuffle: number;
};

/** What to paint: the size of the whole picture, the seed that decides its shapes, and the colour
 *  it's mixed from, as `#RRGGBB`. A `dab` is one soft blot in the corner, `boost` times as strong,
 *  and `core` smaller all around. */
export type Painting = {
  width: number;
  height: number;
  seed: string;
  colour: string;
  dark: boolean;
  dab?: { boost: number; core: number };
  /** The way it's painted, in place of the one the seed decides. */
  look?: Look;
};

/** A transparent picture, four bytes a pixel, a pixel for every two points each way. */
export type Picture = { width: number; height: number; data: Uint8ClampedArray };

/** The colour a picture over `paper` has on average along one row, `share` of the way down it. */
export function colourAlong({ width, height, data }: Picture, share: number, paper: string) {
  const under = channelsOf(paper);
  const row = Math.min(height - 1, Math.floor(share * height)) * width * 4;
  const channel = (at: 0 | 1 | 2) => {
    let sum = 0;
    for (let pixel = row; pixel < row + width * 4; pixel += 4) {
      const covers = (data[pixel + 3] ?? 0) / 255;
      sum += (data[pixel + at] ?? 0) * covers + under[at] * 255 * (1 - covers);
    }
    return Math.round(sum / width);
  };
  return `#${[channel(0), channel(1), channel(2)].map((each) => each.toString(16).padStart(2, "0")).join("")}`;
}

/** A way of painting, such as in washes or in drops. */
export type Look = keyof typeof looks;

type Rgb = readonly [red: number, green: number, blue: number];

type Layer = {
  inside: (x: number, y: number) => number;
  strength: number;
  colour: Rgb;
  edge: number;
  size: number;
  soft: number;
  wetter: number;
  offsetX: number;
  offsetY: number;
};

type Brush = {
  random: () => number;
  aspect: number;
  variety: number;
  ink: (shareOfRange?: number) => Rgb;
  add: (
    inside: Layer["inside"],
    strength: number,
    colour: Rgb,
    edge?: number,
    size?: number,
    soft?: number,
  ) => void;
};

const pointsPerPixel = 2;
const paperTint: Rgb = [0.984, 0.973, 0.945];

/** Paints a watercolour. The same painting and mix always give the same picture. */
export function paint(painting: Painting, mix: Mix): Picture {
  const steps = paintInSteps(painting, mix);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

/** Paints the same watercolour as `paint`, stopping after each layer, for whoever goes on with it
 *  to leave time for something else. */
export function* paintInSteps(painting: Painting, mix: Mix): Generator<void, Picture> {
  const width = Math.ceil(painting.width / pointsPerPixel);
  const height = Math.ceil(painting.height / pointsPerPixel);
  const shuffled = `${painting.seed}~${mix.shuffle}`;
  const random = randomFrom(`${shuffled}p`);
  const noise = noiseFrom(`${painting.seed}n${mix.shuffle}`);
  const layers: Layer[] = [];
  const brush: Brush = {
    random,
    aspect: painting.width / painting.height,
    variety: mix.variety,
    ink: inksAround(painting.colour, mix.range, random),
    add: (inside, strength, colour, edge = 1, size = 1, soft = 0) => {
      const wetter = (random() - 0.5) * 0.7;
      const offsetX = random() * 60;
      const offsetY = random() * 60;
      layers.push({
        inside,
        strength,
        colour,
        edge,
        size: size || 1,
        soft,
        wetter,
        offsetX,
        offsetY,
      });
    },
  };
  if (painting.dab) {
    dab(brush, rgbOf(painting.colour), painting.dab.core);
  } else {
    const look = painting.look ?? lookFor(shuffled, mix.variety);
    looks[look](brush);
    splash(brush, look !== "blooms");
  }
  const reach = painting.dab ? 1 : 1 + (random() - 0.55) * 0.6 * mix.variety;
  const rough = painting.dab ? 1 : 0.55 + 0.75 * mix.variety;
  const light = new Float32Array(width * height * 3).fill(1);
  for (const layer of layers) {
    layOn(light, layer, { width, height, reach, rough, noise, mix, painting });
    yield;
  }
  return onPaper(light, { width, height, noise, mix, painting });
}

const looks = {
  wash: ({ random, aspect, ink, add }: Brush) => {
    const tilt = (random() - 0.5) * 0.5;
    const bottom = 0.6 + random() * 0.25;
    add((x, y) => bottom - y + tilt * (x / aspect - 0.5), 0.3, ink(0.1), 0.25, 1.1, 0.3);
    add((x, y) => bottom - 0.25 - y - tilt * (x / aspect - 0.5), 0.26, ink(0.7), 0.25, 1.4, 0.22);
    add((x, y) => bottom - 0.5 - y + tilt * (x / aspect - 0.5) * 2, 0.2, ink(0.4), 0.2, 1.6, 0.2);
  },
  hills: ({ random, ink, add }: Brush) => {
    const count = 3 + Math.floor(random() * 2);
    for (let i = 0; i < count; i++) {
      const bottom = 0.92 - i * 0.2;
      const phase = random() * 9;
      const often = 1.1 + random() * 1.4;
      const tall = 0.1 + random() * 0.1;
      const hill = (x: number) =>
        Math.sin(x * often + phase) * tall + Math.sin(x * often * 2.3 + phase * 2) * tall * 0.4;
      add((x, y) => bottom - y + hill(x), 0.2, ink(i / count), 1.3, 0.45);
    }
  },
  corner: ({ random, aspect, ink, add }: Brush) => {
    const side = random() < 0.5 ? 0 : aspect;
    for (let i = 0; i < 4; i++) {
      const radius = 1.7 - i * 0.36 + random() * 0.2;
      const across = side + (random() - 0.5) * 0.4;
      const inside: Layer["inside"] = (x, y) =>
        radius * (1 - Math.hypot((x - across) / 1.3, (y + 0.15) / 0.62) / radius);
      add(inside, 0.18, ink(i / 4), 0.7, 0.9, random() * 0.12);
    }
  },
  pools: ({ random, aspect, ink, add }: Brush) => {
    const count = 3 + Math.round(aspect);
    for (let i = 0; i < count; i++) {
      const across = ((i + random()) / count) * aspect;
      const down = random() * 0.35 - 0.1;
      const radius = 0.45 + random() * 0.55;
      const tall = 0.6 + random() * 0.5;
      const inside: Layer["inside"] = (x, y) =>
        (1 - Math.hypot((x - across) / 1.35, (y - down) / tall) / radius) * radius;
      add(inside, 0.15 + random() * 0.1, ink(), 0.9, 1, random() < 0.4 ? 0.22 : 0);
    }
  },
  blooms: ({ random, aspect, ink, add }: Brush) => {
    add((_, y) => 0.95 - y, 0.36, ink(0.1), 0.2, 1, 0.45);
    add((_, y) => 0.5 - y, 0.16, ink(0.6), 0.2, 1.2, 0.3);
    const count = 1 + Math.round(aspect * 0.7);
    for (let i = 0; i < count; i++) {
      const across = ((i + random()) / count) * aspect;
      const down = 0.05 + random() * 0.4;
      const radius = 0.18 + random() * 0.26;
      add((x, y) => radius - Math.hypot(x - across, y - down), -0.2, ink(), 1.5, 0.75);
    }
  },
  ribbon: ({ random, ink, add }: Brush) => {
    const count = 2 + Math.floor(random() * 2);
    for (let i = 0; i < count; i++) {
      const down = 0.12 + i * 0.27 + random() * 0.08;
      const phase = random() * 9;
      const often = 0.7 + random() * 0.8;
      const tall = 0.08 + random() * 0.12;
      const thick = 0.09 + random() * 0.09;
      const inside: Layer["inside"] = (x, y) =>
        thick * (1 + 0.5 * Math.sin(x * 0.9 + phase)) -
        Math.abs(y - down - Math.sin(x * often + phase) * tall);
      add(inside, 0.42, ink(i / count), 1.1, 0.5);
    }
    add((_, y) => 0.6 - y, 0.1, ink(0.2), 0, 1, 0.35);
  },
  strokes: ({ random, aspect, ink, add }: Brush) => {
    const lean = (random() - 0.5) * 0.9;
    const count = Math.round(aspect * (2.6 + random() * 1.6));
    for (let i = 0; i < count; i++) {
      const across = ((i + 0.5 + (random() - 0.5) * 0.5) / count) * aspect;
      const half = (aspect / count) * (0.44 + random() * 0.24);
      const bottom = 0.45 + random() * 0.42;
      const inside: Layer["inside"] = (x, y) =>
        Math.min(half - Math.abs(x - across + lean * (y - 0.3)), bottom - y);
      add(inside, 0.27, ink(), 0.8, 0.4, 0.05);
    }
  },
  drops: ({ random, aspect, ink, add }: Brush) => {
    add((_, y) => 0.7 - y, 0.2, ink(0.1), 0.2, 1, 0.4);
    const count = Math.round(aspect * 5);
    for (let i = 0; i < count; i++) {
      const across = random() * aspect;
      const low = random();
      const down = 0.02 + low * low * 0.8;
      const radius = 0.025 + random() ** 2 * 0.24;
      const inside: Layer["inside"] = (x, y) => radius - Math.hypot(x - across, y - down);
      add(inside, 0.17, ink(), 1, Math.min(0.5, radius * 2.4));
    }
  },
};

const lookNames = Object.keys(looks) as Look[];

function lookFor(seed: string, variety: number): Look {
  const count = 1 + Math.round(variety * (lookNames.length - 1));
  const at = Math.floor(randomFrom(seed)() ** (1 / (1 + variety)) * count);
  return lookNames[at] ?? "wash";
}

function dab({ random, add }: Brush, colour: Rgb, core: number) {
  const count = 2 + Math.floor(random() * 2);
  const wide = 0.9 + random() * 0.75;
  const tall = 0.8 + random() * 0.35;
  const tilt = (random() - 0.5) * 0.7;
  for (let i = 0; i < count; i++) {
    const radius = (0.72 - i * 0.12) * (0.88 + random() * 0.24);
    const across = i ? random() * 0.5 * wide : 0.08;
    const down = i ? (random() - 0.35) * 0.35 : -0.04;
    const inside: Layer["inside"] = (x, y) =>
      radius -
      core -
      Math.hypot((x - across) / wide, (y - down + (x - across) * tilt * 0.35) / tall);
    add(inside, 0.24, colour, 0, 0.8);
  }
}

function splash({ random, aspect, variety, ink, add }: Brush, mayLift: boolean) {
  if (random() < variety * 0.45) {
    const middle = random() * aspect;
    const count = 5 + Math.floor(random() * 6);
    for (let i = 0; i < count; i++) {
      const across = middle + (random() - 0.5) * 1.1;
      const down = 0.15 + random() * 0.6;
      const radius = 0.012 + random() ** 3 * 0.09;
      add((x, y) => radius - Math.hypot(x - across, y - down), 0.2, ink(), 1, 0.16);
    }
  }
  if (mayLift && random() < variety * 0.35) {
    const across = random() * aspect;
    const down = 0.1 + random() * 0.3;
    const radius = 0.12 + random() * 0.16;
    add((x, y) => radius - Math.hypot(x - across, y - down), -0.2, ink(), 1.5, 0.6);
  }
}

type Sheet = {
  width: number;
  height: number;
  noise: (x: number, y: number) => number;
  mix: Mix;
  painting: Painting;
};

function layOn(
  light: Float32Array,
  layer: Layer,
  { width, height, reach, rough, noise, mix, painting }: Sheet & { reach: number; rough: number },
) {
  const wobble = 0.3 * layer.size * rough * 1.5;
  for (let row = 0, at = 0; row < height; row++) {
    const y = row / height / reach;
    for (let column = 0; column < width; column++, at += 3) {
      const x = column / height;
      const { offsetX, offsetY } = layer;
      let inside = layer.inside(x, y);
      if (inside < -0.35 * layer.size) continue;
      inside +=
        ((noise(x * 2.6 + offsetX, y * 2.6 + offsetY) - 0.5) * 0.62 +
          (noise(x * 8 + offsetY, y * 8 + offsetX) - 0.5) * 0.26 +
          (noise(x * 24 + offsetX, y * 24) - 0.5) * 0.09) *
        wobble;
      if (inside <= 0) continue;
      const wet = painting.dab
        ? 1
        : between0And1(
            mix.wet +
              layer.wetter * 0.6 +
              (noise(x * 1.2 + offsetY + 30, y * 1.2 + offsetX) - 0.5) * 2,
          );
      const soft = 0.012 + wet * wet * (painting.dab ? 0.5 : 0.45) + layer.soft * wet * 1.5;
      const edgeWidth = 0.012 + wet * 0.02;
      const body = smooth(Math.min(1, inside / soft));
      const fromEdge = (inside - edgeWidth * 1.3) / edgeWidth;
      const edge = Math.exp(-fromEdge * fromEdge) * layer.edge * (1 - wet) * 0.6;
      if (layer.strength < 0) {
        const lift = body * 0.5 * (1 - Math.min(1, edge * 2));
        for (let c = at; c < at + 3; c++) light[c] = (light[c] ?? 1) * (1 - lift) + lift;
      }
      const pooled = 0.62 + 0.76 * noise(x * 4 + offsetY + 9, y * 4 + offsetX);
      const strength =
        layer.strength < 0 ? edge * 0.2 : body * layer.strength * pooled + edge * layer.strength;
      for (let c = 0; c < 3; c++) {
        light[at + c] = (light[at + c] ?? 1) * (1 - strength * (1 - (layer.colour[c] ?? 1)));
      }
    }
  }
}

function onPaper(light: Float32Array, { width, height, noise, mix, painting }: Sheet): Picture {
  const data = new Uint8ClampedArray(width * height * 4);
  const { dab: isDab, dark } = painting;
  const strength = (0.22 + 0.9 * mix.strength) * (isDab?.boost ?? 1);
  const pixel: [number, number, number] = [0, 0, 0];
  for (let row = 0, at = 0, to = 0; row < height; row++) {
    const fade = isDab ? 1 : smooth(Math.min(1, (1 - row / height) / 0.6));
    for (let column = 0; column < width; column++, at += 3, to += 4) {
      const grain =
        0.86 + 0.28 * noise((column * pointsPerPixel) / 3.1, (row * pointsPerPixel) / 3.1);
      const shown = fade * strength * grain;
      for (let c = 0; c < 3; c++) pixel[c] = (light[at + c] ?? 1) ** shown;
      const covers = 1 - Math.min(...pixel);
      if (covers < 0.002) continue;
      for (let c = 0; c < 3; c++) {
        const share = ((pixel[c] ?? 1) - 1 + covers) / covers;
        data[to + c] = Math.trunc(255 * (dark ? 0.5 + 0.5 * share : (paperTint[c] ?? 1) * share));
      }
      data[to + 3] = Math.trunc(255 * Math.min(1, covers * (dark ? 1.5 : 1)) + 0.5);
    }
  }
  return { width, height, data };
}

function inksAround(colour: string, range: number, random: () => number): Brush["ink"] {
  const [hue, saturation, lightness] = hslOf(colour);
  const lean = random() < 0.5 ? -1 : 1;
  return (share) => {
    const along = share ?? random();
    const wander = range * (6 + 44 * along) * (random() < 0.8 ? lean : -lean);
    const rich = Math.min(1, saturation * (0.95 + 0.25 * random()));
    return rgbFrom(hue + wander, rich, Math.min(0.72, lightness + (random() - 0.35) * 0.2));
  };
}

function randomFrom(seed: string): () => number {
  let state = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    state = Math.imul(state ^ seed.charCodeAt(i), 16777619);
  }
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function noiseFrom(seed: string): (x: number, y: number) => number {
  const random = randomFrom(seed);
  const table = Float32Array.from({ length: 4096 }, random);
  return (x, y) => {
    const left = Math.floor(x);
    const top = Math.floor(y);
    const across = smooth(x - left);
    const down = smooth(y - top);
    const column = left & 63;
    const nextColumn = (left + 1) & 63;
    const row = (top & 63) << 6;
    const nextRow = ((top + 1) & 63) << 6;
    const above =
      (table[column + row] ?? 0) * (1 - across) + (table[nextColumn + row] ?? 0) * across;
    const below =
      (table[column + nextRow] ?? 0) * (1 - across) + (table[nextColumn + nextRow] ?? 0) * across;
    return above * (1 - down) + below * down;
  };
}

function smooth(share: number): number {
  return share * share * (3 - 2 * share);
}

function between0And1(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function channelsOf(colour: string): [number, number, number] {
  const channel = (at: number) => Number.parseInt(colour.slice(at, at + 2), 16) / 255;
  return [channel(1), channel(3), channel(5)];
}

function rgbOf(colour: string): Rgb {
  return rgbFrom(...hslOf(colour));
}

function hslOf(colour: string): [hue: number, saturation: number, lightness: number] {
  const [red, green, blue] = channelsOf(colour);
  const most = Math.max(red, green, blue);
  const least = Math.min(red, green, blue);
  const spread = most - least;
  const lightness = (most + least) / 2;
  if (!spread) return [0, 0, lightness];
  const sixth =
    most === red
      ? ((green - blue) / spread + 6) % 6
      : most === green
        ? (blue - red) / spread + 2
        : (red - green) / spread + 4;
  return [sixth * 60, spread / (1 - Math.abs(2 * lightness - 1)), lightness];
}

function rgbFrom(hue: number, saturation: number, lightness: number): Rgb {
  const channel = (from: number) => {
    const at = (from + (hue + 720) / 30) % 12;
    const depth = saturation * Math.min(lightness, 1 - lightness);
    return lightness - depth * Math.max(-1, Math.min(at - 3, 9 - at, 1));
  };
  return [channel(0), channel(8), channel(4)];
}
