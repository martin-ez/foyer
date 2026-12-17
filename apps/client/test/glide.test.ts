import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { animateFrameByFrame, stopAnimatingFrameByFrame } from "./animation-frames";

vi.mock("react-native", () => import("react-native-web"));
vi.stubEnv("NODE_ENV", "development");
const { glide } = await import("../src/design/motion");

beforeEach(() => {
  animateFrameByFrame();
});

afterEach(stopAnimatingFrameByFrame);

function framesOf(moved: { x: number; y: number }[]) {
  vi.advanceTimersByTime(10_000);
  return moved;
}

describe("paper let go to glide on", () => {
  it("carries on the way it was let go, slowing every frame to a stop", () => {
    const moved: { x: number; y: number }[] = [];

    glide({ x: 0, y: -2 }, (by) => {
      moved.push(by);
      return true;
    });

    const frames = framesOf(moved);
    const total = frames.reduce((sum, by) => sum + by.y, 0);
    expect(total).toBeLessThan(-200);
    expect(frames.every(({ x }) => x === 0)).toBe(true);
    const steps = frames.map(({ y }) => -y).filter((step) => step > 0);
    expect(steps.at(-1)).toBeLessThan(steps[0] ?? 0);
    expect(frames.length).toBeLessThan(10_000 / 16);
  });

  it("goes further the faster it was let go", () => {
    const slow: { x: number; y: number }[] = [];
    const fast: { x: number; y: number }[] = [];

    glide({ x: 0.5, y: 0 }, (by) => slow.push(by) > 0);
    glide({ x: 2, y: 0 }, (by) => fast.push(by) > 0);

    vi.advanceTimersByTime(10_000);
    const distance = (frames: { x: number }[]) => frames.reduce((sum, by) => sum + by.x, 0);
    expect(distance(fast)).toBeGreaterThan(distance(slow) * 2);
  });

  it("stops dead once it can't move any further", () => {
    const moved: { x: number; y: number }[] = [];

    glide({ x: 2, y: 0 }, (by) => {
      moved.push(by);
      return moved.length < 3;
    });

    expect(framesOf(moved)).toHaveLength(3);
  });

  it("only moves the paper by frames that carry it somewhere", () => {
    const moved: { x: number; y: number }[] = [];

    glide({ x: 2, y: 0 }, (by) => {
      moved.push(by);
      return by.x !== 0 || by.y !== 0;
    });

    const frames = framesOf(moved);
    expect(frames.length).toBeGreaterThan(10);
    expect(frames.some(({ x, y }) => x === 0 && y === 0)).toBe(false);
  });

  it("stops where it is when caught", () => {
    const moved: { x: number; y: number }[] = [];
    const stop = glide({ x: 2, y: 0 }, (by) => moved.push(by) > 0);

    vi.advanceTimersByTime(100);
    const caught = moved.length;
    stop?.();

    expect(framesOf(moved)).toHaveLength(caught);
  });

  it("doesn't glide when let go barely moving", () => {
    const moved: { x: number; y: number }[] = [];

    const stop = glide({ x: 0.01, y: 0 }, (by) => moved.push(by) > 0);

    expect(stop).toBeNull();
    expect(framesOf(moved)).toEqual([]);
  });
});
