import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { animateFrameByFrame, stopAnimatingFrameByFrame } from "./animation-frames";

vi.mock("react-native", () => import("react-native-web"));
const { afterNextPaint } = await import("../src/design/motion");

beforeEach(() => {
  animateFrameByFrame();
});

afterEach(stopAnimatingFrameByFrame);

describe("afterNextPaint", () => {
  it("waits out the frame that paints what was just laid out, and calls back on the next", () => {
    const then = vi.fn();

    afterNextPaint(then);
    vi.advanceTimersByTime(16);
    expect(then).not.toHaveBeenCalled();
    vi.advanceTimersByTime(16);

    expect(then).toHaveBeenCalledOnce();
  });
});
