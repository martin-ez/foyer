import { pictureLimits } from "@foyer/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { devicePhotos } from "../../src/pictures/device-photos";
import { iPad } from "./pretend-ipad";

vi.mock("expo", async () => (await import("./pretend-ipad")).expo);
vi.mock("expo-network", async () => (await import("./pretend-ipad")).network);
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

const minutes = 60_000;

beforeEach(() => {
  vi.useFakeTimers();
  iPad.photos.clear();
  iPad.setOnline(true);
});
afterEach(() => {
  vi.useRealTimers();
});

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

  it("is still in iCloud when the iPad couldn't download it", async () => {
    iPad.photos.set("beach", "inCloud");
    expect(await devicePhotos.prepare(picked)).toBe("inCloud");
  });

  it("is still in iCloud when the iPad has no network and waits for it", async () => {
    iPad.setOnline(false);
    iPad.photos.set("beach", new Promise(() => {}));
    const prepared = vi.fn();
    devicePhotos.prepare(picked).then(prepared);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(prepared).toHaveBeenCalledExactlyOnceWith("inCloud");
  });

  it("becomes a picture without a network when it's on the iPad", async () => {
    iPad.setOnline(false);
    iPad.photos.set("beach", made(1200, 800));
    expect(await devicePhotos.prepare(picked)).toEqual(made(1200, 800));
  });

  it("is waited for as long as it takes to download, once the iPad is back on a network", async () => {
    iPad.setOnline(false);
    let download = (_: ReturnType<typeof made>) => {};
    iPad.photos.set("beach", new Promise((resolve) => (download = resolve)));
    const prepared = vi.fn();
    devicePhotos.prepare(picked).then(prepared);
    await vi.advanceTimersByTimeAsync(2000);
    iPad.setOnline(true);
    await vi.advanceTimersByTimeAsync(3 * minutes);
    expect(prepared).not.toHaveBeenCalled();
    download(made(1200, 800));
    await vi.advanceTimersByTimeAsync(0);
    expect(prepared).toHaveBeenCalledExactlyOnceWith(made(1200, 800));
  });

  it("shows from an address that holds the whole of its file", async () => {
    const file = jpeg(1200, 800);
    const shown = await fetch(devicePhotos.show(file));
    expect(shown.headers.get("content-type")).toBe("image/jpeg");
    expect(new Uint8Array(await shown.arrayBuffer())).toEqual(file);
  });
});
