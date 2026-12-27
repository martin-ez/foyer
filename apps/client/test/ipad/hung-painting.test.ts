import { defaultPaint } from "@foyer/shared";
import type { SkPicture } from "@shopify/react-native-skia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HungPainting, type ToHang } from "../../src/design/hung-painting";
import { paces, watercolour } from "../../src/design/tokens";
import { shown } from "./pretend-skia";

const iPadOS = vi.hoisted(() => ({ reduceMotion: (_: boolean) => {} }));

vi.mock("@shopify/react-native-skia", async () => (await import("./pretend-skia")).skia);
vi.mock("react-native", () => ({
  AccessibilityInfo: {
    isReduceMotionEnabled: async () => false,
    addEventListener: (_: string, changed: (reduced: boolean) => void) => {
      iPadOS.reduceMotion = changed;
    },
  },
}));

const density = 0.1;
const { band } = watercolour;
const xmas: ToHang = {
  painting: { seed: "xmas", colour: "#A8434A", dark: false },
  mix: defaultPaint,
  size: {
    width: Math.ceil(band.width * density),
    height: Math.ceil(band.height * density),
    density,
  },
  soaks: false,
};
const shuffled = { ...xmas, mix: { ...defaultPaint, shuffle: defaultPaint.shuffle + 1 } };
const ticked = { ...xmas, soaks: true };
const garden = { ...xmas, painting: { ...xmas.painting, seed: "garden", colour: "#4A7A50" } };
const whole = (of: ToHang) => {
  const pictures: (SkPicture | null)[] = [];
  new HungPainting((picture) => pictures.push(picture)).hang(of);
  return pixels(pictures.at(-1));
};
const bare = new Uint8Array(xmas.size.width * xmas.size.height * 4);
const pixels = (picture: SkPicture | null | undefined) => picture && shown(picture, xmas.size);

function apart(one: Uint8Array | null | undefined, other: Uint8Array | null | undefined): number {
  if (!one || !other) throw new Error("It shows nothing.");
  return one.reduce((sum, value, at) => sum + Math.abs(value - (other[at] ?? 0)), 0) / one.length;
}

function hangOnView() {
  const view = { picture: null as SkPicture | null, times: 0, isDrawing: false };
  const hung = new HungPainting((picture) => {
    if (view.isDrawing) return;
    view.picture = picture;
    view.times++;
  });
  return { hung, view, looks: () => pixels(view.picture) };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  vi.stubGlobal("requestAnimationFrame", (draw: () => void) => setTimeout(draw, 16));
  vi.stubGlobal("cancelAnimationFrame", (frame: number) => clearTimeout(frame));
});

afterEach(() => {
  iPadOS.reduceMotion(false);
  vi.useRealTimers();
});

describe("a painting on a view", () => {
  it("is there as a whole at once, and gone when there's none", () => {
    const { hung, view, looks } = hangOnView();
    hung.hang(xmas);
    expect(apart(looks(), whole(garden))).toBeGreaterThan(1);
    expect(looks()).toEqual(whole(xmas));
    hung.hang(null);
    expect(view.picture).toBeNull();
  });

  it("soaks in over the one before when it's shuffled", () => {
    const { hung, looks } = hangOnView();
    const [before, after] = [whole(xmas), whole(shuffled)];
    hung.hang(xmas);
    hung.hang(shuffled);
    expect(apart(looks(), before)).toBeLessThan(apart(bare, before) / 2);
    vi.advanceTimersByTime(paces.soak.duration / 2);
    expect(looks()).not.toEqual(after);
    vi.advanceTimersByTime(paces.soak.duration);
    expect(looks()).toEqual(after);
  });

  it("soaks in from nothing as it's told to", () => {
    const { hung, looks } = hangOnView();
    hung.hang(xmas);
    hung.hang(ticked);
    const all = whole(ticked);
    expect(apart(looks(), bare)).toBeLessThan(apart(all, bare) / 2);
    vi.advanceTimersByTime(paces.soak.duration + 16);
    expect(looks()).toEqual(all);
  });

  it("goes on soaking in when it's hung again as it is", () => {
    const { hung, looks } = hangOnView();
    hung.hang(xmas);
    hung.hang(ticked);
    vi.advanceTimersByTime(paces.soak.duration / 4);
    hung.hang({ ...ticked, mix: { ...ticked.mix } });
    expect(looks()).not.toEqual(whole(ticked));
    vi.advanceTimersByTime(paces.soak.duration);
    expect(looks()).toEqual(whole(ticked));
  });

  it("shows another place at once, even while paint soaks in", () => {
    const { hung, view, looks } = hangOnView();
    hung.hang(xmas);
    hung.hang(shuffled);
    hung.hang(garden);
    expect(looks()).toEqual(whole(garden));
    const { picture } = view;
    vi.advanceTimersByTime(paces.soak.duration);
    expect(view.picture).toBe(picture);
  });

  it("shows in the end on a view that missed it while it drew", () => {
    const { hung, view, looks } = hangOnView();
    hung.hang(xmas);
    view.isDrawing = true;
    hung.hang(garden);
    view.isDrawing = false;
    vi.runAllTimers();
    expect(looks()).toEqual(whole(garden));
    view.isDrawing = true;
    hung.hang(null);
    view.isDrawing = false;
    vi.runAllTimers();
    expect(view.picture).toBeNull();
  });

  it("is there at once for people who asked for less motion", () => {
    const { hung, looks } = hangOnView();
    iPadOS.reduceMotion(true);
    hung.hang(xmas);
    hung.hang(shuffled);
    expect(looks()).toEqual(whole(shuffled));
  });

  it.each([
    ["while it soaks in", [xmas, shuffled]],
    ["once it's there", [xmas]],
  ])("shows nothing more when it's taken down %s", (_, paintings) => {
    const { hung, view } = hangOnView();
    for (const painting of paintings) hung.hang(painting);
    hung.takeDown();
    const { times } = view;
    vi.runAllTimers();
    expect(view.times).toBe(times);
  });
});
