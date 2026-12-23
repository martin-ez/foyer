import { describe, expect, it } from "vitest";
import {
  keyframesOf,
  styleAt,
  track,
  trackAt,
  trackThrough,
} from "../../src/documents/design/moved-look";
import { paces } from "../../src/documents/design/tokens";

describe("trackAt", () => {
  const fades = { at: [0.2, 0.6], is: [0, 1] };

  it.each([
    [0, 0],
    [0.2, 0],
    [0.4, 0.5],
    [0.6, 1],
    [1, 1],
  ])("follows its value at %d to %d", (value, is) => {
    expect(trackAt(fades, value)).toBeCloseTo(is);
  });
});

describe("trackThrough", () => {
  it("goes through each value on the way", () => {
    const squares = trackThrough((value) => value ** 2, 4);
    for (const value of [0, 0.25, 0.5, 0.75, 1]) {
      expect(trackAt(squares, value)).toBeCloseTo(value ** 2);
    }
  });
});

describe("styleAt", () => {
  it("writes only what the look moves", () => {
    expect(styleAt({ opacity: track(0, 1) }, 0.5)).toEqual({ opacity: "0.5" });
    expect(styleAt({ scale: track(1, 2), widen: track(1, 1.5) }, 1)).toEqual({
      transform: "scale(3, 2)",
    });
    expect(styleAt({ heighten: track(1, 1.5) }, 1)).toEqual({ transform: "scale(1, 1.5)" });
    expect(styleAt({ turn: track(0, 90) }, 0.5)).toEqual({ transform: "rotate(45deg)" });
  });
});

describe("keyframesOf", () => {
  it("runs from where the move is to where it ends, along its curve", () => {
    const run = { from: 0, to: 1, pace: paces.open };
    const frames = keyframesOf({ opacity: track(0, 1) }, run, 0.5);
    const shown = frames.map(({ opacity }) => Number(opacity));
    expect(shown[0]).toBeGreaterThan(0.5);
    expect(shown.at(-1)).toBe(1);
    expect(shown).toEqual([...shown].sort((a, b) => a - b));
    expect(frames.at(0)?.offset).toBe(0);
    expect(frames.at(-1)?.offset).toBe(1);
  });
});
