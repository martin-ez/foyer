import { pictureLimits } from "@foyer/shared/documents";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { devicePhotos } from "../../../src/documents/pictures/device-photos";
import { iPad } from "./pretend-ipad";

vi.mock("expo", async () => (await import("./pretend-ipad")).expo);
vi.mock("react-native", async () => (await import("./pretend-ipad")).reactNative);

const jpeg = (width: number, height: number) =>
  new Uint8Array([
    ...[0xff, 0xd8, 0xff, 0xc0, 0, 17, 8],
    ...[height >> 8, height & 0xff, width >> 8, width & 0xff],
    ...[3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9],
  ]);
const made = (width: number, height: number) => ({
  picture: jpeg(width, height),
  thumbnail: jpeg(width / 4, height / 4),
  width,
  height,
});

const picked = { key: "beach", name: "Beach.heic" };

beforeEach(() => iPad.photos.clear());

describe("a photo from the iPad's own picker", () => {
  it("becomes a picture the household keeps", async () => {
    iPad.photos.set("beach", made(1200, 800));
    expect(await devicePhotos.prepare(picked)).toEqual(made(1200, 800));
  });

  it("becomes nothing when it can't be read", async () => {
    iPad.photos.set("beach", null);
    expect(await devicePhotos.prepare(picked)).toBeNull();
  });

  it("becomes nothing when the household couldn't keep it", async () => {
    iPad.photos.set("beach", made(pictureLimits.picture.side + 400, 800));
    expect(await devicePhotos.prepare(picked)).toBeNull();
  });

  it("shows from an address that holds the whole of its file", async () => {
    const file = jpeg(1200, 800);
    const shown = await fetch(devicePhotos.show(file));
    expect(shown.headers.get("content-type")).toBe("image/jpeg");
    expect(new Uint8Array(await shown.arrayBuffer())).toEqual(file);
  });
});
