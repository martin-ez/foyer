import { jpegSize } from "@foyer/shared/documents";
import { describe, expect, it } from "vitest";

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
