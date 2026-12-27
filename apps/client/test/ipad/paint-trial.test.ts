import { beforeEach, expect, test, vi } from "vitest";

const kept = new Map<string, string>();

vi.stubGlobal("localStorage", {
  getItem: (name: string) => kept.get(name) ?? null,
  setItem: (name: string, value: string) => kept.set(name, value),
});

beforeEach(() => {
  kept.clear();
  vi.resetModules();
});

const open = () => import("../../src/design/paint-trial");

test("Swift paints until Skia is chosen", async () => {
  const { paintedAtFirst, paintedBy } = await open();
  expect([paintedAtFirst, paintedBy.get()]).toEqual(["Swift", "Swift"]);
});

test("the chosen painter paints at once, and still does when Foyer opens again", async () => {
  const before = await open();
  before.choosePainter("Skia");
  expect(before.paintedBy.get()).toBe("Skia");
  vi.resetModules();
  const after = await open();
  expect([after.paintedAtFirst, after.paintedBy.get()]).toEqual(["Skia", "Skia"]);
});
