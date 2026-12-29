import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Steps } from "../src/design/steps";
import { paces } from "../src/design/tokens";

const lessMotion = vi.hoisted(() => {
  const asked = { matches: false };
  vi.stubGlobal("window", { matchMedia: () => asked });
  return asked;
});

const wide = 100;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  lessMotion.matches = false;
  vi.runAllTimers();
  vi.useRealTimers();
});

function daysFromTheTenth({ drawsLate = false } = {}) {
  const asked: number[] = [];
  const steps: Steps = new Steps(10, {
    most: 3,
    settled: (at) => {
      asked.push(at);
      if (!drawsLate) steps.drawn(at);
    },
  });
  steps.wide = wide;
  let time = 0;
  const swipe = (...ways: { to: number; takes: number }[]) => {
    const began = { x: 0, time };
    steps.hold(began);
    let x = 0;
    for (const { to, takes } of ways) {
      const from = x;
      for (const part of [0.25, 0.5, 0.75, 1]) {
        time += takes / 4;
        x = from + (to - from) * part;
        steps.follow({ x, time });
      }
    }
  };
  const letGo = () => {
    steps.letGo(time);
    return steps.goal.get();
  };
  return { steps, asked, swipe, letGo, rests: (by: number) => (time += by) };
}

const settles = () => vi.advanceTimersByTime(paces.turn.duration);

describe("Steps", () => {
  it("follow the finger one for one", () => {
    const { steps, swipe } = daysFromTheTenth();
    swipe({ to: -150, takes: 300 });
    expect(steps.motion.value).toBe(11.5);
    expect(steps.goal.get()).toBe(10);
  });

  it.each([
    { to: -40, on: 10 },
    { to: -60, on: 11 },
    { to: -190, on: 12 },
    { to: -290, on: 13 },
    { to: 40, on: 10 },
    { to: 60, on: 9 },
    { to: 210, on: 8 },
  ])("settle on the nearest step once a finger that went $to rests and lets go", ({ to, on }) => {
    const { steps, asked, swipe, letGo, rests } = daysFromTheTenth();
    swipe({ to, takes: 200 });
    rests(120);
    expect(letGo()).toBe(on);
    settles();
    expect(steps.motion.value).toBe(on);
    expect(asked).toEqual(on === 10 ? [] : [on]);
  });

  it("settle on the nearest step after a slow swipe that never rests", () => {
    const { swipe, letGo } = daysFromTheTenth();
    swipe({ to: -60, takes: 600 });
    expect(letGo()).toBe(11);
  });

  it.each([
    { to: -30, on: 13 },
    { to: -280, on: 13 },
    { to: 30, on: 7 },
  ])("go three on with a flick, however far: $to", ({ to, on }) => {
    const { swipe, letGo } = daysFromTheTenth();
    swipe({ to, takes: 50 });
    expect(letGo()).toBe(on);
  });

  it("don't take a quick twitch for a flick", () => {
    const { swipe, letGo } = daysFromTheTenth();
    swipe({ to: -20, takes: 20 });
    expect(letGo()).toBe(10);
  });

  it("go back to where the swipe began with a flick the other way", () => {
    const { swipe, letGo } = daysFromTheTenth();
    swipe({ to: -220, takes: 400 }, { to: -160, takes: 60 });
    expect(letGo()).toBe(10);
  });

  it("go no further than three with one swipe", () => {
    const { steps, swipe, letGo, rests } = daysFromTheTenth();
    swipe({ to: -450, takes: 600 });
    expect(steps.motion.value).toBe(13);
    rests(120);
    expect(letGo()).toBe(13);
  });

  it("go on from where the first swipe goes when a second comes before they settle", () => {
    const { steps, asked, swipe, letGo } = daysFromTheTenth();
    swipe({ to: -60, takes: 50 });
    letGo();
    vi.advanceTimersByTime(60);
    swipe({ to: -60, takes: 50 });
    expect(letGo()).toBe(16);
    settles();
    expect(steps.motion.value).toBe(16);
    expect(asked).toEqual([13, 16]);
  });

  it("stop under a finger that catches them, and settle on the nearest step", () => {
    const { steps, swipe, letGo } = daysFromTheTenth();
    swipe({ to: -60, takes: 50 });
    letGo();
    vi.advanceTimersByTime(40);
    expect(steps.isRunning).toBe(true);
    swipe();
    const caught = steps.motion.value;
    vi.advanceTimersByTime(500);
    expect(steps.isHeld).toBe(true);
    expect(steps.isRunning).toBe(false);
    expect(steps.motion.value).toBe(caught);
    steps.rest();
    expect(steps.goal.get()).toBe(Math.round(caught));
  });

  it("don't jump when what they settled on is drawn after a finger took hold again", () => {
    const { steps, swipe, letGo } = daysFromTheTenth({ drawsLate: true });
    swipe({ to: -60, takes: 50 });
    letGo();
    settles();
    swipe({ to: -50, takes: 200 });
    steps.drawn(13);
    expect(steps.isHeld).toBe(true);
    expect(steps.motion.value).toBe(13.5);
  });

  it("are on their way until what they settle on is drawn", () => {
    const { steps, swipe, letGo } = daysFromTheTenth({ drawsLate: true });
    expect(steps.isOnWay.get()).toBe(false);
    swipe({ to: -60, takes: 50 });
    letGo();
    settles();
    expect(steps.isOnWay.get()).toBe(true);
    steps.drawn(13);
    expect(steps.isOnWay.get()).toBe(false);
  });

  it("turn by three, and by three more when they're asked to as they go", () => {
    const { steps, asked } = daysFromTheTenth();
    steps.turn(1);
    vi.advanceTimersByTime(60);
    steps.turn(1);
    settles();
    expect(steps.motion.value).toBe(16);
    steps.turn(-1);
    settles();
    expect(steps.motion.value).toBe(13);
    expect(asked).toEqual([13, 16, 13]);
  });

  it("slide to a step that's near, and are at one that's further at once", () => {
    const { steps } = daysFromTheTenth();
    steps.goTo(12);
    expect(steps.motion.value).toBe(10);
    expect(steps.goal.get()).toBe(12);
    settles();
    expect(steps.motion.value).toBe(12);
    steps.goTo(20);
    expect(steps.motion.value).toBe(20);
    expect(steps.goal.get()).toBe(20);
    expect(steps.isRunning).toBe(false);
  });

  it("are at once at a step they never went to, as when a link opens it", () => {
    const { steps, swipe } = daysFromTheTenth();
    swipe({ to: -150, takes: 200 });
    steps.drawn(40);
    expect(steps.isHeld).toBe(false);
    expect(steps.motion.value).toBe(40);
    expect(steps.goal.get()).toBe(40);
    expect(steps.isOnWay.get()).toBe(false);
  });

  it("follow the finger with less motion, then settle at once", () => {
    lessMotion.matches = true;
    const { steps, swipe, letGo } = daysFromTheTenth();
    swipe({ to: -150, takes: 200 });
    expect(steps.motion.value).toBe(11.5);
    letGo();
    vi.advanceTimersByTime(0);
    expect(steps.motion.value).toBe(13);
  });
});
