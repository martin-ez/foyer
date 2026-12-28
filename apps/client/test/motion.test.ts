import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Motion, type MovedElement, moveOnAndOn, moveOnce } from "../src/design/motion";
import { track } from "../src/design/moved-look";
import { whenStill } from "../src/design/stillness";
import type { Pace } from "../src/design/tokens";

const lessMotion = vi.hoisted(() => {
  const asked = { matches: false };
  vi.stubGlobal("window", { matchMedia: () => asked });
  return asked;
});

const even: Pace = { duration: 1000, curve: [0, 0, 1, 1] };
const slide = { translateX: track(0, 100), opacity: track(1, 0) };

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  lessMotion.matches = false;
  vi.runAllTimers();
  vi.useRealTimers();
});

function moved({ takes = 0 } = {}) {
  const animations: { keyframes: Keyframe[]; duration: unknown; cancelled: boolean }[] = [];
  const element: MovedElement = {
    style: { transform: "", opacity: "" },
    animate: (keyframes, { duration }) => {
      vi.advanceTimersByTime(takes);
      const animation = { keyframes, duration, cancelled: false };
      animations.push(animation);
      return { cancel: () => (animation.cancelled = true) } as unknown as Animation;
    },
  };
  return { element, animations };
}

describe("Motion", () => {
  it("puts what's bound to it where its value says", () => {
    const { element } = moved();
    const motion = new Motion(0);
    motion.bind(element, slide);
    motion.set(0.25);
    expect(element.style).toEqual({ transform: "translate(25px, 0px)", opacity: "0.75" });
  });

  it("moves to a value and calls back once it's there", () => {
    const { element, animations } = moved();
    const motion = new Motion(0);
    motion.bind(element, slide);
    const then = vi.fn();
    motion.to(1, even, then);
    expect(animations[0]?.keyframes.at(-1)).toMatchObject({ transform: "translate(100px, 0px)" });

    vi.advanceTimersByTime(500);
    expect(motion.value).toBeCloseTo(0.5);
    expect(then).not.toHaveBeenCalled();

    vi.advanceTimersByTime(500);
    expect(motion.value).toBe(1);
    expect(then).toHaveBeenCalledTimes(1);
    expect(element.style.transform).toBe("translate(100px, 0px)");
    expect(animations[0]?.cancelled).toBe(true);
  });

  it("starts all it moves from the same point, however long each takes to start", () => {
    const [first, last] = [moved({ takes: 100 }), moved({ takes: 100 })];
    const motion = new Motion(0);
    motion.bind(first.element, slide);
    motion.bind(last.element, slide);
    motion.to(1, even);
    expect(last.animations[0]?.keyframes[0]).toMatchObject({ transform: "translate(0px, 0px)" });
    expect(last.animations).toEqual(first.animations);
  });

  it("changes course from where it is, and never calls back for the move it left", () => {
    const { element, animations } = moved();
    const motion = new Motion(0);
    motion.bind(element, slide);
    const then = vi.fn();
    motion.to(1, even, then);
    vi.advanceTimersByTime(400);

    motion.to(0, even);

    expect(animations[1]?.keyframes[0]).toMatchObject({ transform: "translate(40px, 0px)" });
    vi.advanceTimersByTime(1000);
    expect(motion.value).toBe(0);
    expect(then).not.toHaveBeenCalled();
  });

  it("is there at once with reduced motion, and only fades", () => {
    lessMotion.matches = true;
    const motion = new Motion(0);
    const [arrived, faded] = [vi.fn(), vi.fn()];
    motion.to(1, even, arrived);
    expect(motion.value).toBe(1);
    expect(arrived).toHaveBeenCalledTimes(1);

    motion.fade(0, even, faded);
    vi.advanceTimersByTime(500);
    expect(motion.value).toBeCloseTo(0.5);
    expect(faded).not.toHaveBeenCalled();
    vi.advanceTimersByTime(500);
    expect(faded).toHaveBeenCalledTimes(1);
  });

  it("takes along what's bound while it moves", () => {
    const { element, animations } = moved();
    const motion = new Motion(0);
    motion.to(1, even);
    vi.advanceTimersByTime(250);
    motion.bind(element, slide);
    expect(animations[0]?.keyframes[0]).toMatchObject({ transform: "translate(25px, 0px)" });
    expect(animations[0]?.duration).toBeCloseTo(750);
  });

  it("leaves what's let go as its own styles say", () => {
    const { element } = moved();
    const motion = new Motion(1);
    const release = motion.bind(element, slide);
    release();
    motion.set(0.5);
    expect(element.style).toEqual({ transform: "", opacity: "" });
  });
});

describe("moveOnce", () => {
  it("moves an element to where its own styles have it", () => {
    const { element, animations } = moved();
    moveOnce(element, even, { translateY: track(-30, 0) });
    expect(animations[0]?.keyframes[0]).toMatchObject({ transform: "translate(0px, -30px)" });
    expect(animations[0]?.keyframes.at(-1)).toMatchObject({ transform: "translate(0px, 0px)" });
    expect(animations[0]?.duration).toBe(even.duration);
    expect(element.style).toEqual({ transform: "", opacity: "" });
  });

  it("keeps work that can wait until it has landed", () => {
    const work = vi.fn();
    moveOnce(moved().element, even, { translateY: track(-30, 0) });
    whenStill(work);
    vi.advanceTimersByTime(even.duration);
    expect(work).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(work).toHaveBeenCalledTimes(1);
  });
});

describe("moveOnAndOn", () => {
  const breathes = { heighten: track(1, 1.1) };

  it("starts over each time it ends, until it's told to stop", () => {
    const { element, animations } = moved();
    const stop = moveOnAndOn(element, even, breathes);
    vi.advanceTimersByTime(even.duration * 2.5);
    expect(animations).toHaveLength(3);
    stop();
    expect(animations.at(-1)?.cancelled).toBe(true);
    vi.advanceTimersByTime(even.duration * 2);
    expect(animations).toHaveLength(3);
  });

  it("doesn't hold up work that waits until nothing moves", () => {
    const work = vi.fn();
    const stop = moveOnAndOn(moved().element, even, breathes);
    whenStill(work);
    vi.advanceTimersByTime(even.duration);
    expect(work).toHaveBeenCalledTimes(1);
    stop();
  });

  it("stands still with reduced motion", () => {
    lessMotion.matches = true;
    const { element, animations } = moved();
    moveOnAndOn(element, even, breathes);
    vi.advanceTimersByTime(even.duration);
    expect(animations).toHaveLength(0);
  });
});
