import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isReloadHeld } from "../src/frame/reloading";
import type { Photo } from "../src/pictures/photos";
import { Paper } from "../src/writing/paper";
import { noPhotos, PretendDevice } from "./pretend-device";

const photo: Photo = {
  picture: new Uint8Array([1]),
  thumbnail: new Uint8Array([1]),
  width: 1200,
  height: 800,
};

describe("isReloadHeld", () => {
  let device: PretendDevice;
  let preparing: PromiseWithResolvers<Photo>[];

  beforeEach(async () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 22, 9) });
    preparing = [];
    const prepare = () => {
      const next = Promise.withResolvers<Photo>();
      preparing.push(next);
      return next.promise;
    };
    device = new PretendDevice("/", "USD", { ...noPhotos, prepare });
    await device.open();
  });
  afterEach(async () => {
    await device.close();
    vi.useRealTimers();
  });

  function add(...names: string[]): Promise<void> {
    const paper = new Paper(device.home, device.home);
    const spot = { paper, parentId: device.home, rowId: null, aboveId: null };
    return device.editor.pictures.add(
      spot,
      names.map((name) => ({ name })),
    );
  }

  it("is true from when someone adds photos until the last of them is on its page", async () => {
    expect(isReloadHeld()).toBe(false);
    const adding = add("bed", "wall");
    expect(isReloadHeld()).toBe(true);

    preparing[0]?.resolve(photo);
    await vi.advanceTimersByTimeAsync(0);
    expect(isReloadHeld()).toBe(true);

    preparing[1]?.resolve(photo);
    await adding;
    expect(isReloadHeld()).toBe(false);
  });

  it("is false again once a photo can't be prepared", async () => {
    const adding = add("bed");
    preparing[0]?.reject(new Error("It broke."));

    await expect(adding).rejects.toThrow("It broke.");

    expect(isReloadHeld()).toBe(false);
  });
});
