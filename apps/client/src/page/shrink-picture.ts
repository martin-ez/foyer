import { fittedImageSize, type ImageFileKind, imageFileLimits } from "@foyer/shared";

type Size = { width: number; height: number };

/** The sizes a picture is drawn at on its way down from `from` to `to`, each at least half the one
 *  before, which keeps a large shrink as sharp as a small one, ending at `to`. */
export function shrinkSteps(from: Size, to: Size): Size[] {
  const steps: Size[] = [];
  let at = from;
  while (at.width > to.width * 2 || at.height > to.height * 2) {
    at = { width: Math.ceil(at.width / 2), height: Math.ceil(at.height / 2) };
    steps.push(at);
  }
  return [...steps, to];
}

/** The size of each JPEG the household keeps of a picture `size` pixels big: no larger than its
 *  limit, nor than the picture. */
export function sizesKept(size: Size): Record<ImageFileKind, Size> {
  return {
    picture: fittedImageSize(size, imageFileLimits.picture.side),
    thumbnail: fittedImageSize(size, imageFileLimits.thumbnail.side),
  };
}

/** The qualities a JPEG is tried at, from 0 to 100, until it's small enough. */
export const jpegQualities = [85, 75, 65, 50, 35] as const;

/** Encodes a JPEG at the best of `jpegQualities` that keeps it within `limit` bytes. Throws when
 *  even the lowest is too large. */
export async function jpegWithin(
  limit: number,
  encode: (quality: number) => Promise<Uint8Array>,
): Promise<Uint8Array> {
  for (const quality of jpegQualities) {
    const file = await encode(quality);
    if (file.length <= limit) return file;
  }
  throw new Error("The picture can't be made small enough.");
}
