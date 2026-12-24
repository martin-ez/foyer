import { pictureFilesProblem, pictureLimits } from "@foyer/shared/documents";
import { describe, expect, it } from "vitest";

function jpeg(width: number, height: number, bytes = 64): Uint8Array {
  const file = new Uint8Array(bytes);
  file.set([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 8, height >> 8, height & 0xff]);
  file.set([width >> 8, width & 0xff], 9);
  file.set([0xff, 0xd9], bytes - 2);
  return file;
}

const picture = jpeg(1920, 1440);
const thumbnail = jpeg(512, 384);

describe("a picture's files", () => {
  it("are two JPEGs of the same shape, within their limits", () => {
    expect(pictureFilesProblem({ picture, thumbnail })).toBe(null);
  });

  it("have the same shape when shrinking the thumbnail rounded it", () => {
    const files = { picture: jpeg(1920, 1081), thumbnail: jpeg(512, 288) };
    expect(pictureFilesProblem(files)).toBe(null);
  });

  it.each([
    [{ picture: new Uint8Array(64) }, "A picture and its thumbnail must be JPEGs."],
    [
      { picture: jpeg(2560, 1920) },
      "A picture can't be more than 1920 pixels on its longest side.",
    ],
    [
      { thumbnail: jpeg(640, 480) },
      "A thumbnail can't be more than 512 pixels on its longest side.",
    ],
    [
      { picture: jpeg(1920, 1440, pictureLimits.picture.bytes + 1) },
      "A picture can't be larger than 1500 KB.",
    ],
    [
      { thumbnail: jpeg(512, 384, pictureLimits.thumbnail.bytes + 1) },
      "A thumbnail can't be larger than 150 KB.",
    ],
    [{ thumbnail: jpeg(384, 512) }, "A thumbnail must have its picture's shape."],
  ])("can't be others", (files, problem) => {
    expect(pictureFilesProblem({ picture, thumbnail, ...files })).toBe(problem);
  });
});
