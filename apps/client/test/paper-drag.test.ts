import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import { animateFrameByFrame, lyingOf, stopAnimatingFrameByFrame } from "./animation-frames";

vi.mock("react-native", () => import("react-native-web"));
vi.stubEnv("NODE_ENV", "development");
const { PaperDrag } = await import("../src/design/paper-drag");
const { paces } = await import("../src/design/tokens");
const { stillAfterMilliseconds, whenStill } = await import("../src/design/stillness");

type Options = ConstructorParameters<typeof PaperDrag>[1];

const pull = { goesOnAt: 0.3, flick: 0.5 };
let vibrate: Mock<(pattern: number | number[]) => void>;

beforeEach(() => {
  vibrate = animateFrameByFrame();
});

afterEach(() => {
  vi.runAllTimers();
  stopAnimatingFrameByFrame();
});

function paper(at = 0, options: Partial<Options> = {}) {
  const rested: number[] = [];
  const drag = new PaperDrag(at, {
    rests: () => [0, 1],
    letGoAt: pull,
    onRest: (rest) => rested.push(rest),
    ...options,
  });
  return { drag, lying: lyingOf(drag.value, at), rested };
}

describe("dragging paper", () => {
  it("moves point for point with the finger from where it was held", () => {
    const { drag, lying } = paper();
    drag.hold(100, 0, 0);
    drag.follow(25, 16);
    expect(lying()).toBeCloseTo(0.25);
    drag.follow(60, 32);
    expect(lying()).toBeCloseTo(0.6);
  });

  it("says where it lies under the finger while held, and nothing once let go", () => {
    const { drag } = paper();
    expect(drag.heldAt).toBeNull();
    drag.hold(100, 0, 0);
    drag.follow(40, 16);
    expect(drag.heldAt).toBeCloseTo(0.4);
    drag.letGo(200);
    expect(drag.heldAt).toBeNull();
  });

  it("lies under the finger at once when it takes hold after the finger has moved", () => {
    const { drag, lying } = paper();
    drag.hold(100, 12, 50, 0);
    expect(lying()).toBeCloseTo(0.12);
  });

  it("moves the other way where its units grow as the finger moves back", () => {
    const { drag, lying } = paper();
    drag.hold(-100, 0, 0);
    drag.follow(-30, 16);
    expect(lying()).toBeCloseTo(0.3);
  });

  it("measures its units as they span where it was held", () => {
    const { drag, lying } = paper();
    drag.hold((at) => (at === 0 ? 200 : 100), 0, 0);
    drag.follow(50, 16);
    expect(lying()).toBeCloseTo(0.25);
  });

  it("takes a new measure while held, staying under the finger", () => {
    const { drag, lying } = paper();
    drag.hold(100, 0, 0);
    drag.follow(40, 16);
    drag.regrip(200);
    expect(lying()).toBeCloseTo(0.2);
  });

  it("stops at its first and last rests", () => {
    const { drag, lying } = paper();
    drag.hold(100, 0, 0);
    drag.follow(-50, 16);
    expect(lying()).toBe(0);
    drag.follow(150, 32);
    expect(lying()).toBe(1);
  });

  it("slows down past its first and last rests, when asked", () => {
    const { drag, lying } = paper(0, { rests: () => [0, 1, 2], ends: "slow" });
    drag.hold(100, 0, 0);
    drag.follow(-100, 16);
    expect(lying()).toBeCloseTo(-0.3);
  });

  it("slows down past one end only, when asked, and falls back to it when let go", () => {
    const { drag, lying, rested } = paper(0, {
      rests: () => [0, 0],
      ends: { first: "stop", last: "slow" },
    });
    drag.hold(100, 0, 0);
    drag.follow(-100, 16);
    expect(lying()).toBe(0);
    drag.follow(100, 32);
    expect(lying()).toBeCloseTo(0.3);
    drag.letGo(400);
    vi.advanceTimersByTime(1000);
    expect(lying()).toBe(0);
    expect(rested).toEqual([0]);
  });

  it("clicks on a phone as it crosses its let-go point, either way, when felt", () => {
    const { drag } = paper(0, { felt: true });
    drag.hold(100, 0, 0);
    drag.follow(20, 16);
    expect(vibrate).not.toHaveBeenCalled();
    drag.follow(40, 32);
    expect(vibrate).toHaveBeenCalledTimes(1);
    drag.follow(20, 48);
    expect(vibrate).toHaveBeenCalledTimes(2);
  });

  it("doesn't click unless felt", () => {
    const { drag } = paper();
    drag.hold(100, 0, 0);
    drag.follow(40, 16);
    expect(vibrate).not.toHaveBeenCalled();
  });
});

describe("letting go of paper", () => {
  it("goes on once past its let-go point, and comes to rest there", () => {
    const { drag, lying, rested } = paper();
    drag.hold(100, 0, 0);
    drag.follow(40, 100);
    expect(drag.letGo(300)).toBe(1);
    expect(drag.moving).toBe(true);
    vi.advanceTimersByTime(1500);
    expect(lying()).toBe(1);
    expect(rested).toEqual([1]);
    expect(drag.moving).toBe(false);
  });

  it("falls back before its let-go point", () => {
    const { drag, lying, rested } = paper();
    drag.hold(100, 0, 0);
    drag.follow(20, 100);
    expect(drag.letGo(300)).toBe(0);
    vi.advanceTimersByTime(1500);
    expect(lying()).toBe(0);
    expect(rested).toEqual([0]);
  });

  it("finishes the move when flicked, however little it went", () => {
    const { drag } = paper();
    drag.hold(100, 0, 0);
    drag.follow(5, 8);
    drag.follow(10, 16);
    expect(drag.letGo(20)).toBe(1);
  });

  it("carries a hard flick past several rests where it carries, and to the next one where not", () => {
    const row = { rests: () => [0, 1, 2, 3, 4, 5], letGoAt: { goesOnAt: 0.5, flick: 0.2 } };
    const carrying = paper(0, { ...row, carries: true });
    carrying.drag.hold(100, 0, 0);
    carrying.drag.follow(60, 10);
    expect(carrying.drag.letGo(20)).toBe(5);

    const stepping = paper(0, row);
    stepping.drag.hold(100, 0, 0);
    stepping.drag.follow(60, 10);
    expect(stepping.drag.letGo(20)).toBe(1);
  });

  it("carries an ordinary flick only to the next rest where it carries", () => {
    const { drag } = paper(0, {
      rests: () => [0, 1, 2, 3, 4, 5],
      letGoAt: { goesOnAt: 0.5, flick: 0.2 },
      carries: true,
    });
    drag.hold(100, 0, 0);
    drag.follow(10, 10);
    expect(drag.letGo(20)).toBe(1);
  });

  it("counts the finger's speed from when it touched, when it took hold late", () => {
    const late = paper();
    late.drag.hold(100, 10, 16, 0);
    expect(late.drag.letGo(20)).toBe(1);

    const onlyFromTheHold = paper();
    onlyFromTheHold.drag.hold(100, 10, 16);
    expect(onlyFromTheHold.drag.letGo(20)).toBe(0);
  });

  it("carries on at the finger's speed", () => {
    const flicked = paper();
    flicked.drag.hold(100, 0, 0);
    flicked.drag.follow(20, 16);
    flicked.drag.follow(40, 32);
    flicked.drag.letGo(32);
    const still = paper();
    still.drag.hold(100, 0, 0);
    still.drag.follow(40, 16);
    still.drag.letGo(200);

    vi.advanceTimersByTime(16);

    expect(flicked.lying() - 0.4).toBeGreaterThan(2 * (still.lying() - 0.4));
  });

  it("tells how fast the finger holding it moves, in its units, and nothing once it rests or lets go", () => {
    const { drag } = paper();
    drag.hold(100, 0, 0);
    drag.follow(20, 16);
    drag.follow(40, 32);

    expect(drag.fingerSpeed(32)).toBeCloseTo(0.4 / 32);
    expect(drag.fingerSpeed(32 + 200)).toBe(0);
    drag.letGo(32);
    expect(drag.fingerSpeed(32)).toBe(0);
  });

  it("lands on its rest without passing it, however fast it was flicked", () => {
    const { drag, lying } = paper();
    drag.hold(100, 0, 0);
    drag.follow(30, 8);
    drag.follow(60, 16);
    drag.letGo(16);
    const frames: number[] = [];
    for (let frame = 0; frame < 60; frame++) {
      vi.advanceTimersByTime(16);
      frames.push(lying());
    }
    expect(Math.max(...frames)).toBe(1);
    expect(lying()).toBe(1);
  });

  it("says where it's going, or where it lies, when let go without being held", () => {
    const { drag } = paper();
    expect(drag.letGo(0)).toBe(0);
    drag.moveTo(1, paces.travelIn);
    expect(drag.letGo(10)).toBe(1);
    expect(drag.moving).toBe(true);
  });
});

describe("catching paper", () => {
  it("stops it where it is, and holds it there", () => {
    const { drag, lying, rested } = paper();
    drag.moveTo(1, paces.travelIn);
    vi.advanceTimersByTime(100);
    const caught = drag.hold(100, 0, 100);
    expect(caught).toBeGreaterThan(0);
    expect(caught).toBeLessThan(1);
    expect(lying()).toBe(caught);
    expect(drag.moving).toBe(false);
    expect(drag.held).toBe(true);

    vi.advanceTimersByTime(1000);

    expect(lying()).toBe(caught);
    expect(rested).toEqual([]);
  });

  it("measures its let-go point from the rest it came from", () => {
    const halfway = (from: number, to: number) => {
      const { drag } = paper(from);
      drag.moveTo(to, paces.travelIn);
      vi.advanceTimersByTime(100);
      const caught = drag.hold(100, 0, 100);
      drag.follow((0.5 - caught) * 100, 116);
      return drag.letGo(400);
    };
    expect(halfway(0, 1)).toBe(1);
    expect(halfway(1, 0)).toBe(0);
  });
});

describe("moving paper on its own", () => {
  it("moves to a rest at a pace, and lies there", () => {
    const { drag, lying, rested } = paper();
    drag.moveTo(1, paces.travelIn);
    expect(drag.moving).toBe(true);
    expect(drag.heading).toBe(1);
    vi.advanceTimersByTime(paces.travelIn.duration + 50);
    expect(lying()).toBe(1);
    expect(rested).toEqual([1]);
    expect(drag.from).toBe(1);
    expect(drag.moving).toBe(false);
  });

  it("moves to a rest on the let-go spring without a pace", () => {
    const { drag, lying, rested } = paper();
    drag.moveTo(1);
    vi.advanceTimersByTime(1500);
    expect(lying()).toBe(1);
    expect(rested).toEqual([1]);
  });

  it("holds the page as moving until it comes to rest", () => {
    const { drag } = paper();
    const work = vi.fn();
    drag.moveTo(1, paces.travelIn);
    whenStill(work);
    vi.advanceTimersByTime(paces.travelIn.duration - 50);
    vi.advanceTimersByTime(stillAfterMilliseconds);
    expect(work).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100 + stillAfterMilliseconds);
    expect(work).toHaveBeenCalledOnce();
  });

  it("lets the page be still once it's stopped where it is", () => {
    const { drag } = paper();
    const work = vi.fn();
    drag.moveTo(1, paces.travelIn);
    vi.advanceTimersByTime(100);
    drag.restAt(0);
    whenStill(work);
    vi.advanceTimersByTime(stillAfterMilliseconds + 20);
    expect(work).toHaveBeenCalledOnce();
  });

  it("lets the page be still once a move sent elsewhere comes to rest", () => {
    const { drag } = paper();
    const work = vi.fn();
    drag.moveTo(1, paces.travelIn);
    vi.advanceTimersByTime(100);
    drag.moveTo(0, paces.travelIn);
    whenStill(work);
    vi.advanceTimersByTime(paces.travelIn.duration + 50 + stillAfterMilliseconds);
    expect(work).toHaveBeenCalledOnce();
  });

  it("lies at a rest at once, stopping a move", () => {
    const { drag, lying, rested } = paper();
    drag.moveTo(1, paces.travelIn);
    vi.advanceTimersByTime(100);
    drag.restAt(0);
    expect(lying()).toBe(0);
    expect(drag.moving).toBe(false);
    expect(drag.from).toBe(0);
    vi.advanceTimersByTime(1000);
    expect(lying()).toBe(0);
    expect(rested).toEqual([]);
  });
});
