import { createRequire } from "node:module";
import type { SkImage, SkPicture } from "@shopify/react-native-skia";
import type { PaintedSize } from "../../src/design/paint-order";

const inPackage = createRequire(import.meta.url);
const inSkia = createRequire(inPackage.resolve("@shopify/react-native-skia/package.json"));
const canvasKit = await inSkia("canvaskit-wasm/bin/full/canvaskit")();
const types: typeof import("@shopify/react-native-skia") = inSkia("./lib/commonjs/skia/types");
const { JsiSkApi } = inSkia("./lib/commonjs/skia/web/JsiSkia");

/** In place of the package `@shopify/react-native-skia`: the same Skia, which draws without a GPU. */
export const skia = { ...types, Skia: JsiSkApi(canvasKit) as typeof types.Skia };

/** The colours of an image's pixels, four bytes each, multiplied by their alpha. */
export function pixelsOf(image: SkImage, width: number, height: number): Uint8Array {
  const { AlphaType, ColorType } = skia;
  const told = { width, height, alphaType: AlphaType.Premul, colorType: ColorType.RGBA_8888 };
  return Uint8Array.from(image.readPixels(0, 0, told) ?? []);
}

/** The pixels a view of that size shows of a picture. */
export function shown(picture: SkPicture, { width, height, density }: PaintedSize): Uint8Array {
  const surface = skia.Skia.Surface.Make(width, height);
  if (!surface) throw new Error("There's nothing to draw on.");
  const canvas = surface.getCanvas();
  canvas.scale(density, density);
  canvas.drawPicture(picture);
  return pixelsOf(surface.makeImageSnapshot(), width, height);
}
