import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { clock } from "../../src/documents/household/clock";
import { followClock } from "../../src/documents/household/follow-clock";

let stop: () => void;
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 22, 23, 50) });
  vi.stubGlobal("window", new EventTarget());
  stop = followClock();
});

afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("goes on to the new day only once someone touches the app", () => {
  vi.advanceTimersByTime(20 * 60_000);
  expect(clock.get().today).toBe("2026-12-22");

  window.dispatchEvent(new Event("pointerdown"));

  expect(clock.get().today).toBe("2026-12-23");
});

it("goes on to the new day when someone comes back to the app", () => {
  vi.advanceTimersByTime(20 * 60_000);

  window.dispatchEvent(new Event("focus"));

  expect(clock.get().today).toBe("2026-12-23");
});
