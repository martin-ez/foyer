import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { animateFrameByFrame, stopAnimatingFrameByFrame } from "./animation-frames";

vi.mock("react-native", () => import("react-native-web"));
vi.stubEnv("NODE_ENV", "development");
const { Sticking } = await import("../src/page/blank-sticker");
const { paces } = await import("../src/design/tokens");

beforeEach(() => {
  animateFrameByFrame();
});

afterEach(stopAnimatingFrameByFrame);

describe("Sticking", () => {
  it("starts open with its words, the first choice marked", () => {
    const sticking = new Sticking({ x: 10, y: 20 }, "Sow", {});
    expect(sticking.getState()).toEqual({ words: "Sow", highlight: 0, open: true });
    expect(sticking.at).toEqual({ x: 10, y: 20 });
  });

  it("moves the marked choice round the choices, and back to the first as words are typed", () => {
    const sticking = new Sticking({ x: 0, y: 0 }, "", {});
    const heard = vi.fn();
    sticking.subscribe(heard);
    sticking.step(-1, 3);
    expect(sticking.getState().highlight).toBe(2);
    sticking.step(1, 3);
    expect(sticking.getState().highlight).toBe(0);
    sticking.step(1, 0);
    expect(sticking.getState().highlight).toBe(0);
    sticking.step(1, 3);
    sticking.type("Bulbs");
    expect(sticking.getState()).toMatchObject({ words: "Bulbs", highlight: 0 });
    expect(heard).toHaveBeenCalledTimes(4);
  });

  it("puts back what it was made from once when it's dropped, then lets it go", () => {
    const putBack = vi.fn();
    const sticking = new Sticking({ x: 0, y: 0 }, "Sow", { putBack });
    const gone = vi.fn();
    sticking.drop(gone);
    sticking.drop(gone);
    expect(sticking.getState().open).toBe(false);
    expect(putBack).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1_000);
    expect(gone).toHaveBeenCalledTimes(1);
  });

  it("puts nothing back when it becomes an item, and lets it go once its list has rolled up and it has faded", () => {
    const putBack = vi.fn();
    const sticking = new Sticking({ x: 0, y: 0 }, "Sow", { putBack });
    const gone = vi.fn();
    sticking.become(gone);
    sticking.drop(vi.fn());
    expect(sticking.getState().open).toBe(false);
    vi.advanceTimersByTime(paces.ink.duration + 40);
    expect(gone).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1_000);
    expect(gone).toHaveBeenCalledTimes(1);
    expect(putBack).not.toHaveBeenCalled();
  });
});
