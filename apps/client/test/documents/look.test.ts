import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deviceName } from "../../src/documents/settings/device-name";

let kept: Map<string, string>;
let heard: (event: { key: string }) => void;

beforeEach(() => {
  vi.resetModules();
  kept = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
  });
  vi.stubGlobal("window", {
    addEventListener: (_: string, listener: typeof heard) => {
      heard = listener;
    },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const open = () => import("../../src/documents/settings/look");

describe("the look of this device", () => {
  it("is like the device until someone chooses", async () => {
    const { isDark, look } = await open();
    expect([isDark(look.get(), true), isDark(look.get(), false)]).toEqual([true, false]);
  });

  it("stays as chosen the next time Foyer opens, whatever the device is", async () => {
    (await open()).chooseLook("dark");
    vi.resetModules();
    const { isDark, look } = await open();
    expect(isDark(look.get(), false)).toBe(true);
  });

  it("changes in every tab of the browser", async () => {
    const { chooseLook, look } = await open();
    chooseLook("dark");
    const [key = ""] = kept.keys();
    kept.set(key, "light");
    heard({ key });
    expect(look.get()).toBe("light");
  });

  it("is like the device when what's kept makes no sense", async () => {
    (await open()).chooseLook("dark");
    for (const key of kept.keys()) kept.set(key, "purple");
    vi.resetModules();
    expect((await open()).look.get()).toBe("device");
  });
});

describe("deviceName", () => {
  it.each([
    ["phone", { touch: true, apple: true, shorterSide: 390 }],
    ["iPad", { touch: true, apple: true, shorterSide: 834 }],
    ["tablet", { touch: true, apple: false, shorterSide: 800 }],
    ["computer", { touch: false, apple: true, shorterSide: 900 }],
  ])("is a %s", (name, device) => {
    expect(deviceName(device)).toBe(name);
  });
});
