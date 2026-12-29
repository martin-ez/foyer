import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lookAtClock } from "../src/household/clock";
import { followMinutes, isOver } from "../src/household/minute-of-day";

const setTime = (day: number, hour: number, minute: number) =>
  vi.setSystemTime(new Date(2026, 11, day, hour, minute));

beforeEach(() => {
  vi.stubGlobal("document", new EventTarget());
  vi.useFakeTimers({ now: new Date(2026, 11, 22, 17, 59) });
  lookAtClock();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("whether something is over", () => {
  it("is from the minute it ends", () => {
    expect(isOver("2026-12-22T18:00")).toBe(false);

    setTime(22, 18, 0);

    expect(isOver("2026-12-22T18:00")).toBe(true);
  });

  it("is on the days after it, and isn't on those before", () => {
    expect(isOver("2026-12-21T23:00")).toBe(true);
    expect(isOver("2026-12-23T09:00")).toBe(false);
  });

  it("is never for what's only done once it's ticked", () => {
    expect(isOver(null)).toBe(false);
  });

  it("stays as it was at midnight until Foyer shows the new day", () => {
    setTime(23, 0, 5);
    expect(isOver("2026-12-22T18:00")).toBe(true);
    expect(isOver("2026-12-23T00:00")).toBe(false);

    lookAtClock();

    expect(isOver("2026-12-23T00:00")).toBe(true);
  });
});

describe("following the minutes", () => {
  it("tells everyone who follows, within seconds of another", () => {
    const seen = ["", ""];
    const stops = seen.map((_, who) =>
      followMinutes(() => {
        seen[who] = isOver("2026-12-22T18:00") ? "over" : "not yet";
      }),
    );

    vi.advanceTimersByTime(50_000);
    expect(seen).toEqual(["not yet", "not yet"]);
    vi.advanceTimersByTime(20_000);
    expect(seen).toEqual(["over", "over"]);

    for (const stop of stops) stop();
  });

  it("tells who follows as soon as Foyer comes back into sight, and as it shows another day", () => {
    const changed = vi.fn();
    const stop = followMinutes(changed);

    document.dispatchEvent(new Event("visibilitychange"));
    expect(changed).toHaveBeenCalledTimes(1);

    setTime(23, 9, 0);
    lookAtClock();
    expect(changed).toHaveBeenCalledTimes(2);
    stop();
  });

  it("goes on for the others once someone stops, and for whoever follows after everyone did", () => {
    const [one, other, later] = [vi.fn(), vi.fn(), vi.fn()];
    const stops = [followMinutes(one), followMinutes(other)];

    stops[0]?.();
    vi.advanceTimersByTime(60_000);
    stops[1]?.();
    const told = other.mock.calls.length;
    const stop = followMinutes(later);
    vi.advanceTimersByTime(60_000);
    stop();

    expect(one).not.toHaveBeenCalled();
    expect(told).toBeGreaterThan(0);
    expect(other).toHaveBeenCalledTimes(told);
    expect(later).toHaveBeenCalled();
  });
});
