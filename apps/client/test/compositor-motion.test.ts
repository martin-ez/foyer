import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Motion, type MovedElement } from "../src/design/compositor-motion";
import { stillAfterMilliseconds, whenStill } from "../src/design/stillness";

type Ran = { keyframes: Keyframe[]; options: KeyframeAnimationOptions; cancelled: boolean };

function element(): MovedElement & { ran: Ran[] } {
  const ran: Ran[] = [];
  return {
    ran,
    style: { transform: "", opacity: "" },
    animate: (keyframes, options) => {
      const run: Ran = { keyframes, options, cancelled: false };
      ran.push(run);
      return {
        cancel: () => {
          run.cancelled = true;
        },
      } as Animation;
    },
  };
}

const slide = { translateX: { at: [0, 1], is: [0, 100] } };
const evenly = { duration: 100, curve: "even" as const };

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.runAllTimers();
  vi.useRealTimers();
});

describe("Motion on the web", () => {
  it("lays a bound view where the value is, and moves it at once when the value is set", () => {
    const motion = new Motion(0.5);
    const view = element();

    motion.bind(view, slide);
    expect(view.style.transform).toBe("translateX(50px)");

    motion.set(1);
    expect(view.style.transform).toBe("translateX(100px)");
    expect(motion.value).toBe(1);
  });

  it("runs a move on each bound view as keyframes, and lays it at the end once the move is over", () => {
    const motion = new Motion(0);
    const view = element();
    const then = vi.fn();
    motion.bind(view, slide);

    motion.to(1, evenly, then);
    expect(view.ran).toHaveLength(1);
    expect(view.ran[0]?.options).toMatchObject({ duration: 100, fill: "forwards" });
    expect(view.ran[0]?.keyframes.at(-1)).toMatchObject({ transform: "translateX(100px)" });
    expect(then).not.toHaveBeenCalled();

    vi.advanceTimersByTime(100);
    expect(then).toHaveBeenCalledWith({ finished: true });
    expect(view.style.transform).toBe("translateX(100px)");
    expect(view.ran[0]?.cancelled).toBe(true);
  });

  it("stops a move where it has got to, and tells it it didn't finish", () => {
    const motion = new Motion(0);
    const view = element();
    const then = vi.fn();
    motion.bind(view, slide);

    motion.to(1, evenly, then);
    vi.advanceTimersByTime(25);
    motion.stop();

    expect(then).toHaveBeenCalledWith({ finished: false });
    expect(motion.value).toBeCloseTo(0.25);
    expect(view.style.transform).toBe(`translateX(${motion.value * 100}px)`);
    vi.advanceTimersByTime(100);
    expect(then).toHaveBeenCalledTimes(1);
  });

  it("starts a move from where the last one had got to, which hears it didn't finish", () => {
    const motion = new Motion(0);
    const first = vi.fn();
    motion.bind(element(), slide);

    motion.to(1, evenly, first);
    vi.advanceTimersByTime(50);
    motion.to(0, evenly);

    expect(first).toHaveBeenCalledWith({ finished: false });
    expect(motion.value).toBeCloseTo(0.5);
  });

  it("moves a view bound partway through a move along with the rest of it", () => {
    const motion = new Motion(0);
    motion.to(1, evenly);
    vi.advanceTimersByTime(50);
    const view = element();

    motion.bind(view, slide);

    expect(view.style.transform).toBe("translateX(50px)");
    expect(view.ran[0]?.options.duration).toBe(50);
  });

  it("leaves a view where it is once it's unbound", () => {
    const motion = new Motion(0);
    const view = element();
    const unbind = motion.bind(view, slide);

    unbind();
    motion.set(1);

    expect(view.style.transform).toBe("translateX(0px)");
  });

  it("holds the page as moving while a move runs, so work waiting for stillness waits", () => {
    const motion = new Motion(0);
    const work = vi.fn();

    motion.to(1, evenly);
    whenStill(work);
    vi.advanceTimersByTime(evenly.duration + stillAfterMilliseconds - 1);
    expect(work).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(work).toHaveBeenCalledTimes(1);
  });

  it("lets the page be still once a move is stopped", () => {
    const motion = new Motion(0);
    const work = vi.fn();
    motion.to(1, evenly);
    whenStill(work);

    motion.stop();
    vi.advanceTimersByTime(stillAfterMilliseconds);

    expect(work).toHaveBeenCalledTimes(1);
  });

  it("puts the value at the end at once when the move has no time to run", () => {
    const motion = new Motion(0);
    const then = vi.fn();

    motion.to(1, { duration: 0, curve: "even" }, then);

    expect(motion.value).toBe(1);
    expect(then).toHaveBeenCalledWith({ finished: true });
  });
});
