/** A colour's red, green and blue, each from 0 to 1. */
export type Rgb = readonly [red: number, green: number, blue: number];

/** The channels of a colour written as `#RRGGBB`. */
export function channelsOf(colour: string): [number, number, number] {
  const channel = (at: number) => Number.parseInt(colour.slice(at, at + 2), 16) / 255;
  return [channel(1), channel(3), channel(5)];
}

/** The hue in degrees, the saturation and the lightness of a colour written as `#RRGGBB`. */
export function hslOf(colour: string): [hue: number, saturation: number, lightness: number] {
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

/** How far apart in brightness two colours are, from 1 to 21, as WCAG counts it. Words are easy to read
 *  from 4.5. */
export function contrast(one: Rgb, other: Rgb): number {
  const [light = 0, dark = 0] = [one, other].map(brightness).sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

/** The colour of a hue, with any number of degrees, a saturation and a lightness. */
export function rgbFrom(hue: number, saturation: number, lightness: number): Rgb {
  const channel = (from: number) => {
    const at = (from + (hue + 720) / 30) % 12;
    const depth = saturation * Math.min(lightness, 1 - lightness);
    return lightness - depth * Math.max(-1, Math.min(at - 3, 9 - at, 1));
  };
  return [channel(0), channel(8), channel(4)];
}

function brightness(colour: Rgb): number {
  const [red = 0, green = 0, blue = 0] = colour.map((share) =>
    share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** The average colour, as `#RRGGBB`, of a row of `pixels` over `paper`. Their colours are already
 *  multiplied by their alpha. */
export function averageOver(paper: string, pixels: Uint8Array): string {
  const under = channelsOf(paper);
  const channel = (at: 0 | 1 | 2) => {
    let sum = 0;
    for (let pixel = 0; pixel < pixels.length; pixel += 4) {
      sum += (pixels[pixel + at] ?? 0) + under[at] * (255 - (pixels[pixel + 3] ?? 0));
    }
    return Math.round((sum * 4) / pixels.length);
  };
  return `#${[channel(0), channel(1), channel(2)].map((each) => each.toString(16).padStart(2, "0")).join("")}`;
}
