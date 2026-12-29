import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { followStepFingers } from "../src/design/step-fingers";
import { Steps } from "../src/design/steps";
import { paces } from "../src/design/tokens";
import { fingerHolds } from "../src/frame/finger";

vi.hoisted(() => {
  const window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false }) });
  vi.stubGlobal("window", window);
});

const wide = 100;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  fingerHolds.set(null);
  vi.runAllTimers();
  vi.useRealTimers();
});

function daysUnderFinger({ isOnDays = true } = {}) {
  const steps: Steps = new Steps(10, { most: 3, settled: (at) => steps.drawn(at) });
  steps.wide = wide;
  const page = new EventTarget();
  const fingers = followStepFingers(page as HTMLElement, steps, () => isOnDays);
  let at = { clientX: 0, clientY: 0, pointerId: 1, pointerType: "touch" };
  const tell = (target: EventTarget, type: string) =>
    target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), at));
  return {
    steps,
    fingers,
    down(clientX: number, { clientY = 300, pointerType = "touch" } = {}) {
      at = { ...at, clientX, clientY, pointerType };
      tell(page, "pointerdown");
    },
    move(clientX: number, clientY = at.clientY) {
      at = { ...at, clientX, clientY };
      tell(window, "pointermove");
    },
    lift(): "presses" | "presses nothing" {
      tell(window, "pointerup");
      return tell(page, "click") ? "presses" : "presses nothing";
    },
    cancel: () => tell(window, "pointercancel"),
  };
}

describe("a finger on days side by side", () => {
  it("moves them once it goes across, and presses nothing as it lifts", () => {
    const { steps, down, move, lift } = daysUnderFinger();
    down(300);
    move(290);
    move(240);
    expect(steps.motion.value).toBe(10.5);
    expect(lift()).toBe("presses nothing");
    expect(steps.isHeld).toBe(false);
  });

  it("presses what it taps", () => {
    const { steps, down, move, lift } = daysUnderFinger();
    down(300);
    move(296);
    expect(lift()).toBe("presses");
    expect(steps.motion.value).toBe(10);
  });

  it("leaves them alone when it goes down the page, also once it turns aside", () => {
    const { steps, down, move } = daysUnderFinger();
    down(300);
    move(288, 340);
    move(200, 340);
    expect(steps.isHeld).toBe(false);
    expect(steps.motion.value).toBe(10);
  });

  it("leaves a swipe from the left edge of the screen to the menu", () => {
    const { steps, down, move } = daysUnderFinger();
    down(5);
    move(120);
    expect(steps.isHeld).toBe(false);
  });

  it("only counts for a finger, and not for a mouse", () => {
    const { steps, down, move } = daysUnderFinger();
    down(300, { pointerType: "mouse" });
    move(200);
    expect(steps.isHeld).toBe(false);
  });

  it("leaves them alone while something else is held", () => {
    const { steps, down, move } = daysUnderFinger();
    down(300);
    fingerHolds.set("date");
    move(200);
    expect(steps.isHeld).toBe(false);
    expect(fingerHolds.get()).toBe("date");
  });

  it("catches them while they move by themselves, without a press", () => {
    const { steps, down, lift } = daysUnderFinger();
    steps.turn(1);
    vi.advanceTimersByTime(40);
    down(200);
    const caught = steps.motion.value;
    vi.advanceTimersByTime(paces.turn.duration);
    expect(steps.motion.value).toBe(caught);
    expect(lift()).toBe("presses nothing");
    expect(steps.goal.get()).toBe(Math.round(caught));
  });

  it("still presses what's beside them while they move by themselves", () => {
    const { steps, down, lift } = daysUnderFinger({ isOnDays: false });
    steps.turn(1);
    vi.advanceTimersByTime(40);
    down(200);
    expect(steps.isRunning).toBe(true);
    expect(lift()).toBe("presses");
  });

  it("lets them settle on the nearest once the device takes it away, or something else does", () => {
    const taken = daysUnderFinger();
    taken.down(300);
    taken.move(290);
    taken.move(130);
    taken.cancel();
    expect(taken.steps.goal.get()).toBe(12);
    expect(fingerHolds.get()).toBeNull();

    const dropped = daysUnderFinger();
    dropped.down(300);
    dropped.move(290);
    dropped.move(130);
    dropped.fingers.drop();
    expect(dropped.steps.goal.get()).toBe(12);
    dropped.move(300);
    expect(dropped.steps.isHeld).toBe(false);
  });

  it("moves nothing once they're no longer followed", () => {
    const { steps, fingers, down, move } = daysUnderFinger();
    fingers.stop();
    down(300);
    move(200);
    expect(steps.isHeld).toBe(false);
  });
});
