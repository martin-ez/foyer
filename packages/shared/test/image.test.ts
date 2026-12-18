import {
  fittedImageSize,
  imageCaptionProblem,
  imageFileAt,
  imageFilePath,
  imageOnSticker,
  imageStickerSize,
  isSameShape,
  jpegSize,
  limitImageCaption,
  nextStickerSpot,
  pageMargin,
  stickerGap,
} from "@foyer/shared";
import { describe, expect, it } from "vitest";

/** The start of a JPEG file: its start, an APP0 segment, and a baseline frame of this size. */
function jpegOf(width: number, height: number, frame = 0xc0): Uint8Array {
  const app0 = [0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 1, 1, 0, 0, 1, 0, 1, 0, 0];
  const sof = [frame, 0x00, 0x11, 8, height >> 8, height & 0xff, width >> 8, width & 0xff, 3];
  const components = [1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1];
  return new Uint8Array([0xff, 0xd8, ...app0, 0xff, ...sof, ...components, 0xff, 0xda]);
}

describe("jpegSize", () => {
  it("reads a JPEG's size from its frame's header", () => {
    expect(jpegSize(jpegOf(1920, 1440))).toEqual({ width: 1920, height: 1440 });
  });

  it("reads a progressive JPEG's size", () => {
    expect(jpegSize(jpegOf(384, 512, 0xc2))).toEqual({ width: 384, height: 512 });
  });

  it("refuses a file that isn't a JPEG", () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    expect(jpegSize(png)).toBe(null);
  });

  it("refuses a JPEG cut short before its frame", () => {
    expect(jpegSize(jpegOf(1920, 1440).slice(0, 12))).toBe(null);
  });

  it("refuses a JPEG whose frame has no size", () => {
    expect(jpegSize(jpegOf(0, 1440))).toBe(null);
  });
});

describe("isSameShape", () => {
  it("takes a thumbnail shrunk from its picture", () => {
    const picture = { width: 1920, height: 1081 };
    expect(isSameShape(picture, fittedImageSize(picture, 512))).toBe(true);
  });

  it("refuses a thumbnail of another shape", () => {
    expect(isSameShape({ width: 1920, height: 1440 }, { width: 512, height: 512 })).toBe(false);
  });
});

describe("fittedImageSize", () => {
  it("shrinks a picture to fit its longest side, keeping its shape", () => {
    expect(fittedImageSize({ width: 4032, height: 3024 }, 1920)).toEqual({
      width: 1920,
      height: 1440,
    });
    expect(fittedImageSize({ width: 3024, height: 4032 }, 512)).toEqual({
      width: 384,
      height: 512,
    });
  });

  it("never enlarges a small picture", () => {
    expect(fittedImageSize({ width: 300, height: 200 }, 1920)).toEqual({ width: 300, height: 200 });
  });
});

describe("a picture's sticker", () => {
  it("is always 144 points wide, with the picture 132 wide inside it", () => {
    expect(imageStickerSize({ width: 1920, height: 1440 }, true).width).toBe(144);
    expect(imageOnSticker({ width: 1920, height: 1440 })).toEqual({ width: 132, height: 99 });
  });

  it("follows the picture's shape from a wide 4:3 to a tall 3:4", () => {
    expect(imageOnSticker({ width: 1000, height: 1000 }).height).toBe(132);
    expect(imageOnSticker({ width: 3000, height: 1000 }).height).toBe(99);
    expect(imageOnSticker({ width: 1000, height: 3000 }).height).toBe(176);
  });

  it("is drawn wide while its picture's size is unknown", () => {
    expect(imageOnSticker({ width: 0, height: 0 }).height).toBe(99);
  });

  it("is taller with a line under its picture", () => {
    const image = { width: 1920, height: 1440 };
    expect(imageStickerSize(image, false).height).toBe(6 + 99 + 6);
    expect(imageStickerSize(image, true).height).toBe(6 + 99 + 5 + 13.75 + 8);
  });

  it("sets where automatic placement puts the next sticker under it", () => {
    const page = { width: 595, height: 842 };
    const height = imageStickerSize({ width: 1000, height: 3000 }, true).height;
    const below = nextStickerSpot(page, [{ y: 100, kind: null, height }], "task");
    expect(below).toEqual({ x: pageMargin, y: 100 + height + stickerGap });
  });
});

describe("imageCaptionProblem", () => {
  it("takes an empty caption, for none", () => {
    expect(imageCaptionProblem("")).toBe(null);
  });

  it("refuses a caption over 500 characters, counted as code points", () => {
    expect(imageCaptionProblem(`${"a".repeat(499)}🌱`)).toBe(null);
    expect(imageCaptionProblem("a".repeat(501))).toBe(
      "A caption can't be longer than 500 characters.",
    );
  });

  it("is met by a caption cut to the limit", () => {
    expect(imageCaptionProblem(limitImageCaption("a".repeat(600)))).toBe(null);
  });
});

describe("a picture's addresses", () => {
  it("names each of its files, and reads them back", () => {
    const id = "01937a2b-5c6d-7e8f-9a0b-1c2d3e4f5a6b";
    expect(imageFilePath(id, "thumbnail")).toBe(`/images/${id}/thumbnail`);
    expect(imageFileAt(imageFilePath(id, "picture"))).toEqual({ imageId: id, kind: "picture" });
  });

  it("names no file for other addresses", () => {
    expect(imageFileAt("/images/x/original")).toBe(null);
    expect(imageFileAt("/images/x/picture/more")).toBe(null);
  });
});
