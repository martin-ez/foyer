import type { PaintValue } from "@foyer/shared";
import {
  AlphaType,
  BlendMode,
  ClipOp,
  ColorType,
  FilterMode,
  MipmapMode,
  type SkImage,
  Skia,
  type SkPath,
  type SkPicture,
  type SkRuntimeEffect,
  type SkShader,
  type SkSurface,
  TileMode,
} from "@shopify/react-native-skia";
import type { Painting } from "./composition";
import type { Track } from "./moved-look";
import { noiseTile, orderOf, type PaintedSize, sideOfTile, tile } from "./paint-order";
import { partsOfCoat, valueNames } from "./paint-shaders";
import { grainShader, mostCoats, paintShader, paperShader } from "./skia-shaders";
import type { Sides, Trim } from "./trim";

/** How to paint a painting: how much of its paint has `soaked` in, from 0 to 1, how much of it shows,
 *  the picture it's painted `over`, if any, and what its `trim` leaves of it. */
export type PaintedAs = {
  soaked?: number;
  opacity?: number;
  over?: SkPicture;
  trim?: Trim | undefined;
};

const numbersInCoat = partsOfCoat.length * 4;
const widestPaper = 4096;

let ready: SkiaPainter | null = null;

/** The painter of all the app, which gets ready the first time it's asked for. */
export function skiaPainter(): SkiaPainter {
  ready ??= new SkiaPainter();
  return ready;
}

/** Paints watercolours with Skia, as pictures that its views draw on the GPU. */
export class SkiaPainter {
  readonly #paints = effect(paintShader);
  readonly #noise: SkShader;
  readonly #paperNoise: SkShader;
  readonly #tiles = new Map<number, SkShader>();

  constructor() {
    const noise = noiseTile();
    this.#noise = repeated(imageOf(noise, tile), FilterMode.Linear);
    this.#paperNoise = repeated(imageOf(noise, tile / 4), FilterMode.Nearest);
  }

  /** What to draw for a painting, in the points of the page. Paint that hasn't all soaked in yet is
   *  still wet and on its way to its edges. It goes on to the right as far as its paper does, for a
   *  page that grows before it's painted as wide. */
  paint(
    painting: Painting,
    mix: PaintValue,
    size: PaintedSize,
    { soaked = 1, opacity = 1, over, trim }: PaintedAs = {},
  ): SkPicture {
    const { values, coats } = orderOf(painting, mix, size);
    const count = Math.min(mostCoats, coats.length / numbersInCoat);
    const told = [soaked, opacity, count, ...valueNames.map((name) => values[name])];
    const uniforms = new Array<number>(told.length + mostCoats * numbersInCoat).fill(0);
    for (let at = 0; at < told.length; at++) uniforms[at] = told[at] ?? 0;
    for (let at = 0; at < count * numbersInCoat; at++) uniforms[told.length + at] = coats[at] ?? 0;
    const shader = this.#paints.makeShaderWithChildren(uniforms, [
      this.#noise,
      this.#tileAt(size.density),
    ]);
    const paint = Skia.Paint();
    paint.setShader(trim?.shows ? faded(shader, trim.shows, size.height) : shader);
    const recorder = Skia.PictureRecorder();
    const canvas = recorder.beginRecording(
      Skia.XYWHRect(0, 0, widestPaper, size.height / size.density),
    );
    if (over) canvas.drawPicture(over);
    if (trim?.sides) canvas.clipPath(within(trim.sides, size), ClipOp.Intersect, true);
    canvas.scale(1 / size.density, 1 / size.density);
    canvas.drawRect(Skia.XYWHRect(0, 0, widestPaper * size.density, size.height), paint);
    return recorder.finishRecordingAsPicture();
  }

  /** A tile of the grain of the paper, 256 points each way, with `density` pixels for each point. */
  grain(isDark: boolean, density: number): SkImage {
    return this.#drawTile(grainShader, sideOfTile(density), Number(isDark));
  }

  #tileAt(density: number): SkShader {
    const side = sideOfTile(density);
    const made =
      this.#tiles.get(side) ?? repeated(this.#drawTile(paperShader, side, 0), FilterMode.Nearest);
    this.#tiles.set(side, made);
    return made;
  }

  #drawTile(shader: string, side: number, isDark: number): SkImage {
    const surface = offscreen(side, side);
    const paint = Skia.Paint();
    paint.setShader(
      effect(shader).makeShaderWithChildren([tile / side, isDark], [this.#paperNoise]),
    );
    surface.getCanvas().drawRect(Skia.XYWHRect(0, 0, side, side), paint);
    surface.flush();
    const image = surface.makeImageSnapshot().makeNonTextureImage();
    if (!image) throw new Error("The GPU can't draw the paper.");
    return image;
  }
}

function within({ left, right }: Sides, { width, height, density }: PaintedSize): SkPath {
  const [wide, tall] = [width / density, height / density];
  const down = (index: number, all: readonly number[]) => (tall * index) / (all.length - 1);
  const corners = [
    ...left.map((x, index, all) => ({ x, y: down(index, all) })),
    ...right.map((x, index, all) => ({ x: wide - x, y: down(index, all) })).reverse(),
  ];
  return Skia.Path.Polygon(corners, true);
}

function faded(shader: SkShader, { at, is }: Track, height: number): SkShader {
  const [top, bottom] = [Skia.Point(0, 0), Skia.Point(0, height)];
  const shows = is.map((opacity) => Float32Array.of(0, 0, 0, opacity));
  const fades = Skia.Shader.MakeLinearGradient(top, bottom, shows, [...at], TileMode.Clamp);
  return Skia.Shader.MakeBlend(BlendMode.DstIn, shader, fades);
}

function offscreen(width: number, height: number): SkSurface {
  const surface = Skia.Surface.MakeOffscreen(width, height);
  if (!surface) throw new Error("The GPU can't paint.");
  return surface;
}

function effect(shader: string): SkRuntimeEffect {
  const made = Skia.RuntimeEffect.Make(shader);
  if (!made) throw new Error("A shader of the paint doesn't work.");
  return made;
}

function imageOf(noise: Uint8Array, side: number): SkImage {
  const readAsItIs = AlphaType.Premul;
  const image = Skia.Image.MakeImage(
    { width: side, height: side, alphaType: readAsItIs, colorType: ColorType.RGBA_8888 },
    Skia.Data.fromBytes(noise.slice(0, side * side * 4)),
    side * 4,
  );
  if (!image) throw new Error("The GPU can't take the noise.");
  return image;
}

function repeated(image: SkImage, filter: FilterMode): SkShader {
  return image.makeShaderOptions(TileMode.Repeat, TileMode.Repeat, filter, MipmapMode.None);
}
