import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Holdable } from "../../src/calendar/holdable";
import { type Held, Holding } from "../../src/calendar/holding";
import { followKeys } from "../../src/frame/page-keys";
import { completePointerEvents, hearsPointers } from "../../src/ipad/pointers";
import { pressOnPage } from "../../src/ipad/pressed-keys";
import { asElement, iPad, PretendView } from "./pretend-ipad";

vi.mock("expo", async () => (await import("./pretend-ipad")).expo);
vi.mock("expo-haptics", async () => (await import("./pretend-ipad")).haptics);
vi.mock("react-native", async () => (await import("./pretend-ipad")).reactNative);

const day = "2026-12-22";
const swimming: Holdable = {
  id: "swimming",
  place: "swimming 2026-12-22",
  occurrence: day,
  when: { starts: `${day}T10:00`, ends: `${day}T11:00`, timeZone: "Europe/Madrid" },
  name: "Swimming",
  hue: "sage",
  minutes: 60,
  on: { at: 600, lies: { left: "0%", right: "0%", marginLeft: 0, marginRight: 0 } },
};
const [hourTall, firstHour] = [60, 7];
const yAt = (hour: number) => (hour - firstHour) * hourTall;

const finger = (name: string, x: number, y: number) =>
  Object.assign(new Event(name), {
    nativeEvent: { pointerId: 1, clientX: x, clientY: y, button: 0, pointerType: "touch" },
  }) as unknown as PointerEvent;

function timeline({ isAlone = false } = {}) {
  const view = () =>
    asElement(
      Object.assign(new PretendView(), {
        setPointerCapture: () => {},
        getBoundingClientRect: () => ({ top: 0, bottom: 1210 }),
        scrollTop: 0,
      }),
    );
  const [dropped, turned]: [Held[], number[]] = [[], []];
  const under = { top: 0, bottom: 0 };
  const ground = { day, firstHour, hourTall, hours: view(), window: view(), scroll: view(), under };
  const holding = new Holding({
    ground: () => ground,
    turn: isAlone ? null : (by) => turned.push(by),
    lifted: () => {},
    dropped: (held) => dropped.push(held),
  });
  return { holding, dropped, turned };
}

const rest = () => vi.advanceTimersByTime(400);
const moveTo = (x: number, y: number) => {
  hearsPointers.onPointerMove?.(finger("pointermove", x, y) as never);
  vi.advanceTimersByTime(20);
};
const letGo = () => hearsPointers.onPointerUp?.(finger("pointerup", 0, 0) as never);
const pressEscape = () =>
  pressOnPage({
    key: "Escape",
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    repeat: false,
  });
const takenAway = () => hearsPointers.onPointerCancel?.(finger("pointercancel", 0, 0) as never);

beforeAll(completePointerEvents);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  let frames = 0;
  const waiting = new Map<number, ReturnType<typeof setTimeout>>();
  vi.stubGlobal("requestAnimationFrame", (each: (now: number) => void) => {
    frames += 1;
    waiting.set(
      frames,
      setTimeout(() => each(performance.now()), 16),
    );
    return frames;
  });
  vi.stubGlobal("cancelAnimationFrame", (frame: number) => clearTimeout(waiting.get(frame)));
  iPad.taps = 0;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("something held on the iPad's calendar", () => {
  it("goes to the hour it's let go at, and the finger feels the lift and each new time", () => {
    const { holding, dropped } = timeline();
    holding.press(finger("pointerdown", 200, yAt(10.5)), swimming, false);
    rest();
    expect(iPad.taps).toBe(1);
    expect(iPad.holdsTouches).toBe(true);

    moveTo(200, yAt(10.75));
    moveTo(200, yAt(10.75) + 1);
    moveTo(200, yAt(12.5));
    letGo();

    expect(iPad.taps).toBe(3);
    expect(dropped).toMatchObject([{ id: "swimming", day, at: 720, minutes: 60 }]);
    expect(iPad.holdsTouches).toBe(false);
  });

  it("ends later when it's held by its end", () => {
    const { holding, dropped } = timeline();
    holding.press(finger("pointerdown", 200, yAt(11)), swimming, true);
    rest();
    moveTo(200, yAt(12.5));
    letGo();
    expect(dropped).toMatchObject([{ at: 600, minutes: 150 }]);
  });

  it.each([
    ["after at the window's right edge", 830, 1, "2026-12-23"],
    ["before at the window's left edge", 4, -1, "2026-12-21"],
  ])("goes to the day %s", (_, x, by, goesTo) => {
    const { holding, turned } = timeline();
    holding.press(finger("pointerdown", 400, yAt(10.5)), swimming, false);
    rest();
    moveTo(x, yAt(10.5));
    vi.advanceTimersByTime(700);
    expect(turned).toEqual([by]);
    expect(holding.held.get()?.day).toBe(goesTo);
    letGo();
  });

  it("stays on its day at the window's edges where there's no other", () => {
    const { holding, dropped } = timeline({ isAlone: true });
    holding.press(finger("pointerdown", 400, yAt(10.5)), swimming, false);
    rest();
    moveTo(830, yAt(12.5));
    vi.advanceTimersByTime(700);
    letGo();
    expect(dropped).toMatchObject([{ day, at: 720 }]);
  });

  it("stays where it was when the iPad takes the finger away", () => {
    const { holding, dropped } = timeline();
    holding.press(finger("pointerdown", 200, yAt(10.5)), swimming, false);
    rest();
    moveTo(200, yAt(12.5));
    takenAway();
    expect(dropped).toEqual([]);
    expect(holding.held.get()).toBeNull();
  });

  it("goes back to where it was with Escape, which does nothing else until nothing is held", () => {
    const { holding, dropped } = timeline();
    const leftToThePage: boolean[] = [];
    const stop = followKeys(({ defaultPrevented }) => leftToThePage.push(!defaultPrevented));
    holding.press(finger("pointerdown", 200, yAt(10.5)), swimming, false);
    rest();
    moveTo(200, yAt(12.5));
    pressEscape();
    expect(dropped).toEqual([]);
    expect(holding.held.get()).toBeNull();
    pressEscape();
    expect(leftToThePage).toEqual([false, true]);
    stop();
  });

  it("isn't held by a finger that moves on before it rested", () => {
    const { holding, dropped } = timeline();
    holding.press(finger("pointerdown", 200, yAt(10.5)), swimming, false);
    moveTo(200, yAt(12));
    rest();
    letGo();
    expect(dropped).toEqual([]);
    expect(iPad.taps).toBe(0);
  });
});
