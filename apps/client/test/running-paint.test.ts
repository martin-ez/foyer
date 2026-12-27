import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { trackAt } from "../src/design/moved-look";
import { paintRunIn, paintShows, RunningPaint } from "../src/design/running-paint";
import { isMoving, whenStill } from "../src/design/stillness";
import type { Pace } from "../src/design/tokens";

const lessMotion = vi.hoisted(() => {
  const asked = { matches: false };
  vi.stubGlobal("window", { matchMedia: () => asked });
  return asked;
});

const pace: Pace = { duration: 1000, curve: [0, 0, 1, 1] };

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  lessMotion.matches = false;
  vi.runAllTimers();
  vi.useRealTimers();
});

const looks = ({ motion }: RunningPaint) => ({
  isIn: trackAt(paintRunIn, motion.value),
  shows: trackAt(paintShows, motion.value),
});

describe("paint that runs over a row", () => {
  it("runs in, stays, and fades by the time it was given", () => {
    const paint = new RunningPaint();
    const gone = vi.fn();
    expect(looks(paint).isIn).toBe(0);
    paint.run(pace, gone);
    vi.advanceTimersByTime(200);
    expect(looks(paint).isIn).toBeGreaterThan(0);
    expect(looks(paint).isIn).toBeLessThan(1);
    vi.advanceTimersByTime(300);
    expect(looks(paint)).toEqual({ isIn: 1, shows: 1 });
    vi.advanceTimersByTime(300);
    expect(looks(paint).isIn).toBe(1);
    expect(looks(paint).shows).toBeLessThan(1);
    expect(gone).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    expect(looks(paint).shows).toBe(0);
    expect(gone).toHaveBeenCalledTimes(1);
  });

  it("lets what waits for the page to be still go on while it stays", () => {
    const paint = new RunningPaint();
    const work = vi.fn();
    paint.run({ ...pace, duration: 5000 }, () => {});
    whenStill(work);
    vi.advanceTimersByTime(1000);
    expect(isMoving()).toBe(true);
    expect(work).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1500);
    expect(isMoving()).toBe(false);
    expect(work).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    expect(isMoving()).toBe(true);
  });

  it.each([100, 500, 800])("is gone at once when it's stopped after %i ms", (after) => {
    const paint = new RunningPaint();
    const gone = vi.fn();
    paint.run(pace, gone);
    vi.advanceTimersByTime(after);
    paint.stop();
    expect(looks(paint).isIn).toBe(0);
    expect(isMoving()).toBe(false);
    vi.advanceTimersByTime(2000);
    expect(looks(paint).isIn).toBe(0);
    expect(gone).not.toHaveBeenCalled();
  });

  it("starts over when it runs again", () => {
    const paint = new RunningPaint();
    const [first, second] = [vi.fn(), vi.fn()];
    paint.run(pace, first);
    vi.advanceTimersByTime(800);
    paint.run(pace, second);
    expect(looks(paint).isIn).toBe(0);
    vi.advanceTimersByTime(1000);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("is there at once with reduced motion, stays as long, and fades", () => {
    lessMotion.matches = true;
    const paint = new RunningPaint();
    const gone = vi.fn();
    paint.run(pace, gone);
    expect(looks(paint)).toEqual({ isIn: 1, shows: 1 });
    vi.advanceTimersByTime(600);
    expect(looks(paint)).toEqual({ isIn: 1, shows: 1 });
    vi.advanceTimersByTime(200);
    expect(looks(paint).shows).toBeGreaterThan(0);
    expect(looks(paint).shows).toBeLessThan(1);
    vi.advanceTimersByTime(200);
    expect(gone).toHaveBeenCalledTimes(1);
  });
});
