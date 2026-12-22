import { isSameShape, jpegSize } from "../jpeg";

/** The most a picture's two files may be: the picture, and its thumbnail of the same shape, each
 *  at most `side` pixels on its longest side and `bytes` long. */
export const pictureLimits = {
  picture: { side: 1920, bytes: 1_500_000 },
  thumbnail: { side: 512, bytes: 150_000 },
} as const;

/** Which of a picture's files: the picture itself, or its thumbnail. */
export type PictureFile = keyof typeof pictureLimits;

/** The most the household's pictures may take in all, in bytes. */
export const pictureStorageLimit = 1_500_000_000;

/** Why these can't be a picture's files, as a sentence, or null if they can: JPEGs of the same
 *  shape, each within its limits. */
export function pictureFilesProblem(files: Record<PictureFile, Uint8Array>): string | null {
  const picture = jpegSize(files.picture);
  const thumbnail = jpegSize(files.thumbnail);
  if (!picture || !thumbnail) return "A picture and its thumbnail must be JPEGs.";
  for (const [file, size] of [
    ["picture", picture],
    ["thumbnail", thumbnail],
  ] as const) {
    const { side, bytes } = pictureLimits[file];
    const name = file === "picture" ? "A picture" : "A thumbnail";
    if (Math.max(size.width, size.height) > side) {
      return `${name} can't be more than ${side} pixels on its longest side.`;
    }
    if (files[file].length > bytes) return `${name} can't be larger than ${bytes / 1000} KB.`;
  }
  return isSameShape(picture, thumbnail) ? null : "A thumbnail must have its picture's shape.";
}
