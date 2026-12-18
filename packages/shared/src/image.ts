import { limitText } from "./item";
import type { PageSize } from "./page";

/** The most a picture's two files may be: the picture, and its thumbnail of the same shape, each
 *  at most `side` pixels on its longest side and `bytes` long. */
export const imageFileLimits = {
  picture: { side: 1920, bytes: 1_500_000 },
  thumbnail: { side: 512, bytes: 150_000 },
} as const;

/** Which of a picture's files: the picture itself, or its thumbnail. */
export type ImageFileKind = keyof typeof imageFileLimits;

/** The most the household's pictures may take in all, in bytes, leaving the rest of the free
 *  plan's storage for ink and everything else. */
export const imagesStorageLimit = 1_500_000_000;

/** The most characters a picture's caption can have, counted as Unicode code points. */
export const imageCaptionLimit = 500;

/** Why a picture can't have this caption, as a sentence, or null if it can. Expects the caption
 *  trimmed. It can be empty, for none. */
export function imageCaptionProblem(caption: string): string | null {
  if (Array.from(caption).length > imageCaptionLimit) {
    return `A caption can't be longer than ${imageCaptionLimit} characters.`;
  }
  return null;
}

/** The start of `caption`, cut to at most `imageCaptionLimit` characters. */
export function limitImageCaption(caption: string): string {
  return limitText(caption, imageCaptionLimit);
}

/** The address a picture's file is fetched from, on the backend's own site. */
export function imageFilePath(imageId: string, kind: ImageFileKind): string {
  return `/images/${imageId}/${kind}`;
}

/** The image and file an address from `imageFilePath` names, or null for any other address. */
export function imageFileAt(path: string): { imageId: string; kind: ImageFileKind } | null {
  const match = path.match(/^\/images\/([^/]+)\/(picture|thumbnail)$/);
  return match?.[1] && match[2] ? { imageId: match[1], kind: match[2] as ImageFileKind } : null;
}

/** A picture's sticker, as the boards draw it, in points: always this wide, with the picture inset
 *  by `inset` on its paper, `gap` above its caption's line and `foot` under it. */
export const imageSticker = { width: 144, inset: 6, gap: 5, line: 13.75, foot: 8 } as const;

/** The shapes a picture's sticker shows it in, as its height over its width: from a wide 4:3 to a
 *  tall 3:4. A longer picture is cropped to fit, only on the sticker. */
export const imageShapes = { widest: 3 / 4, tallest: 4 / 3 } as const;

/** The size of the picture on its sticker, in points: as wide as the sticker inside its inset, and
 *  as tall as the picture's shape allows. A picture of no size yet is drawn wide. */
export function imageOnSticker(image: { width: number; height: number }): PageSize {
  const width = imageSticker.width - imageSticker.inset * 2;
  const shape = image.width > 0 && image.height > 0 ? image.height / image.width : 0;
  const height =
    width *
    Math.min(Math.max(shape || imageShapes.widest, imageShapes.widest), imageShapes.tallest);
  return { width, height };
}

/** The size of a picture's sticker, in points: its picture on sticker paper, with a line under it
 *  for its caption, or for saying it's waiting to send. */
export function imageStickerSize(
  image: { width: number; height: number },
  withLine: boolean,
): PageSize {
  const { inset, gap, line, foot, width } = imageSticker;
  const under = withLine ? gap + line + foot : inset;
  return { width, height: inset + imageOnSticker(image).height + under };
}

/** The size of a picture, in pixels, shrunk to fit `side` on its longest side, keeping its shape. */
export function fittedImageSize(
  image: { width: number; height: number },
  side: number,
): { width: number; height: number } {
  const scale = Math.min(1, side / Math.max(image.width, image.height, 1));
  return {
    width: Math.max(1, Math.round(image.width * scale)),
    height: Math.max(1, Math.round(image.height * scale)),
  };
}

/** Whether a thumbnail has its picture's shape, to within the rounding of shrinking it. */
export function isSameShape(
  picture: { width: number; height: number },
  thumbnail: { width: number; height: number },
): boolean {
  const off = Math.abs(thumbnail.width * picture.height - thumbnail.height * picture.width);
  return off <= (picture.width + picture.height) / 2;
}

/** The size of a JPEG file, in pixels, read from its frame's header, or null when it isn't a
 *  JPEG. It reads only the segments' headers, not the picture. */
export function jpegSize(file: Uint8Array): { width: number; height: number } | null {
  if (file.length < 4 || file[0] !== 0xff || file[1] !== 0xd8) return null;
  let at = 2;
  while (at + 4 <= file.length) {
    if (file[at] !== 0xff) return null;
    const marker = file[at + 1] ?? 0;
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) return null;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      at += 2;
      continue;
    }
    const length = ((file[at + 2] ?? 0) << 8) | (file[at + 3] ?? 0);
    if (length < 2) return null;
    if (startsFrame(marker)) {
      if (at + 9 > file.length) return null;
      const height = ((file[at + 5] ?? 0) << 8) | (file[at + 6] ?? 0);
      const width = ((file[at + 7] ?? 0) << 8) | (file[at + 8] ?? 0);
      return width > 0 && height > 0 ? { width, height } : null;
    }
    at += 2 + length;
  }
  return null;
}

function startsFrame(marker: number): boolean {
  return marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
}
