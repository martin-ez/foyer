import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { animateFrameByFrame, lyingOf, stopAnimatingFrameByFrame } from "./animation-frames";

vi.mock("react-native", () => import("react-native-web"));
vi.stubEnv("NODE_ENV", "development");
const { Animated } = await import("react-native");
const { letGo } = await import("../src/design/motion");

beforeEach(() => {
  animateFrameByFrame();
});

afterEach(stopAnimatingFrameByFrame);

function comesToRest(to: number, velocity: number, pointsPerUnit?: number) {
  const value = new Animated.Value(0);
  const lying = lyingOf(value, 0);
  const frames: number[] = [];
  let restedAfter = -1;
  const start = Date.now();
  letGo(value, to, velocity, false, pointsPerUnit).start(({ finished }) => {
    if (finished) restedAfter = Date.now() - start;
  });
  while (restedAfter < 0 && frames.length < 300) {
    vi.advanceTimersByTime(16);
    frames.push(lying());
  }
  return { restedAfter, frames };
}

describe("the spring something let go of comes to rest on", () => {
  it("lands on its mark, never passing it, even let go fast toward it", () => {
    const { frames } = comesToRest(100, 3000);
    expect(Math.max(...frames)).toBe(100);
    expect(frames.at(-1)).toBe(100);
  });

  it("brings a move measured in units to rest when the same move in points would", () => {
    const inPoints = comesToRest(300, 0);
    const inUnits = comesToRest(1, 0, 300);
    expect(inUnits.restedAfter).toBeGreaterThan(0);
    expect(Math.abs(inUnits.restedAfter - inPoints.restedAfter)).toBeLessThanOrEqual(16);
  });
});
