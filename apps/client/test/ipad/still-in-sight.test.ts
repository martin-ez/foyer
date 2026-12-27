import { beforeEach, describe, expect, it, vi } from "vitest";
import { whenStillInSight } from "../../src/design/still-in-sight";
import { holdMoving } from "../../src/design/stillness";

const iPadOS = vi.hoisted(() => ({ show: (_: "active" | "background") => {} }));

vi.mock("react-native", () => ({
  AppState: {
    currentState: "active",
    addEventListener: (_: string, changed: (state: string) => void) => {
      iPadOS.show = changed;
    },
  },
}));

beforeEach(() => {
  vi.useFakeTimers();
  iPadOS.show("active");
  return () => vi.useRealTimers();
});

describe("whenStillInSight", () => {
  it("draws once nothing moves", () => {
    const draw = vi.fn();
    const stop = holdMoving();
    whenStillInSight(draw);
    vi.runAllTimers();
    expect(draw).not.toHaveBeenCalled();
    stop();
    vi.runAllTimers();
    expect(draw).toHaveBeenCalledTimes(1);
  });

  it("waits until Foyer is in sight again, and then draws once", () => {
    const draw = vi.fn();
    iPadOS.show("background");
    whenStillInSight(draw);
    vi.runAllTimers();
    expect(draw).not.toHaveBeenCalled();
    iPadOS.show("active");
    iPadOS.show("background");
    iPadOS.show("active");
    expect(draw).toHaveBeenCalledTimes(1);
  });

  it("draws nothing once it's dropped, whatever it waits for", () => {
    const draw = vi.fn();
    whenStillInSight(draw)();
    vi.runAllTimers();
    iPadOS.show("background");
    const drop = whenStillInSight(draw);
    vi.runAllTimers();
    drop();
    iPadOS.show("active");
    expect(draw).not.toHaveBeenCalled();
  });
});
