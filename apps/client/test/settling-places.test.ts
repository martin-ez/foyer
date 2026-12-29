import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MovedElement } from "../src/design/motion";
import { SettlingPlaces } from "../src/design/settling-places";
import { Steps } from "../src/design/steps";
import { paces } from "../src/design/tokens";

vi.hoisted(() => {
  vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
});

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.runAllTimers();
  vi.useRealTimers();
});

function viewDrawnAt(downWith: (firstDay: number) => number) {
  let drawnAt = 0;
  const steps: Steps = new Steps(0, { most: 3, settled: draw });
  steps.wide = 100;
  const places = new SettlingPlaces<number>(steps);
  const stop = places.follow();
  const element = {
    style: { transform: "", opacity: "" },
    animate: () => ({ cancel: () => {} }) as unknown as Animation,
  } satisfies MovedElement;
  const slides = vi.fn();
  const remove = places.add(element, (layout) => layout, slides);
  function draw(at: number) {
    drawnAt = at;
    steps.drawn(at);
    places.drawn(at, downWith);
  }
  places.drawn(0, downWith);
  const seen = () => {
    steps.motion.set(steps.motion.value);
    const slid = /translate\([^,]+, (-?[\d.]+)px\)/.exec(element.style.transform)?.[1] ?? "0";
    return downWith(drawnAt) + Number(slid);
  };
  return { steps, places, seen, slides, stop, remove };
}

const settles = () => vi.advanceTimersByTime(paces.turn.duration);

describe("SettlingPlaces", () => {
  it("leave a view where it is while a finger moves the days", () => {
    const { steps, seen } = viewDrawnAt((at) => 80 + at * 20);
    steps.hold({ x: 0, time: 0 });
    steps.follow({ x: -150, time: 300 });
    expect(seen()).toBe(80);
  });

  it("slide a view to where it lies with the days they settle on", () => {
    const { steps, seen } = viewDrawnAt((at) => 80 + at * 20);
    steps.goTo(2);
    vi.advanceTimersByTime(paces.turn.duration / 3);
    const partway = seen();
    expect(partway).toBeGreaterThan(80);
    expect(partway).toBeLessThan(120);
  });

  it("have it where it's drawn once the days are still", () => {
    const { steps, seen, slides } = viewDrawnAt((at) => 80 + at * 20);
    steps.goTo(2);
    settles();
    expect(seen()).toBe(120);
    expect(slides).toHaveBeenLastCalledWith(null);
  });

  it("never slide a view that stays where it is", () => {
    const { steps, slides } = viewDrawnAt(() => 80);
    steps.goTo(2);
    settles();
    expect(slides).not.toHaveBeenCalled();
  });

  it("go on from where a view is when a finger catches the days, and they go elsewhere", () => {
    const { steps, seen } = viewDrawnAt((at) => 80 + at * 20);
    steps.goTo(3);
    vi.advanceTimersByTime(paces.turn.duration / 6);
    const caught = seen();
    steps.hold({ x: 0, time: 0 });
    expect(seen()).toBeCloseTo(caught);
    steps.follow({ x: 300, time: 500 });
    steps.rest();
    settles();
    expect(seen()).toBe(80 + steps.goal.get() * 20);
  });

  it("leave a view alone once it's removed, or nothing follows the days", () => {
    const removed = viewDrawnAt((at) => 80 + at * 20);
    removed.remove();
    removed.steps.goTo(2);
    expect(removed.slides).not.toHaveBeenCalled();

    const stopped = viewDrawnAt((at) => 80 + at * 20);
    stopped.stop();
    stopped.steps.goTo(2);
    expect(stopped.slides).not.toHaveBeenCalled();
  });
});
