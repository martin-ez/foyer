import { isSameShape } from "@foyer/shared";
import { describe, expect, it } from "vitest";
import { jpegQualities, jpegWithin, shrinkSteps, sizesKept } from "../src/page/shrink-picture";

describe("shrinking a picture", () => {
  it("keeps a picture no larger than 1920 pixels and its thumbnail no larger than 512", () => {
    expect(sizesKept({ width: 4032, height: 3024 })).toEqual({
      picture: { width: 1920, height: 1440 },
      thumbnail: { width: 512, height: 384 },
    });
    expect(sizesKept({ width: 300, height: 400 })).toEqual({
      picture: { width: 300, height: 400 },
      thumbnail: { width: 300, height: 400 },
    });
  });

  it("gives a picture and its thumbnail the same shape", () => {
    for (const size of [
      { width: 4031, height: 3023 },
      { width: 1000, height: 2999 },
      { width: 5000, height: 7 },
    ]) {
      const { picture, thumbnail } = sizesKept(size);
      expect(isSameShape(picture, thumbnail)).toBe(true);
    }
  });

  it("shrinks in steps of no more than half, ending at the size asked for", () => {
    expect(shrinkSteps({ width: 4032, height: 3024 }, { width: 512, height: 384 })).toEqual([
      { width: 2016, height: 1512 },
      { width: 1008, height: 756 },
      { width: 512, height: 384 },
    ]);
    expect(shrinkSteps({ width: 1600, height: 1200 }, { width: 1600, height: 1200 })).toEqual([
      { width: 1600, height: 1200 },
    ]);
  });

  it("encodes at the best quality that fits, or fails when none does", async () => {
    const tried: number[] = [];
    const encode = async (quality: number) => {
      tried.push(quality);
      return new Uint8Array(quality * 10);
    };

    expect((await jpegWithin(700, encode)).length).toBe(650);
    expect(tried).toEqual([85, 75, 65]);
    await expect(jpegWithin(100, encode)).rejects.toThrow("can't be made small enough");
    expect(tried.slice(3)).toEqual([...jpegQualities]);
  });
});
