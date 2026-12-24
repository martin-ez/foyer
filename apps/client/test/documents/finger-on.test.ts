import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FingerOn } from "../../src/documents/design/finger-on";
import { whenStill } from "../../src/documents/design/stillness";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("a finger on something", () => {
  it("keeps other work waiting until it's lifted, however long it rests", () => {
    const [finger, work] = [new FingerOn(), vi.fn()];
    whenStill(work);
    finger.landed();
    vi.advanceTimersByTime(5000);
    expect(work).not.toHaveBeenCalled();

    finger.lifted();
    vi.advanceTimersByTime(1000);
    expect(work).toHaveBeenCalledTimes(1);
  });

  it("lets work go on once it's lifted, even if it landed twice", () => {
    const [finger, work] = [new FingerOn(), vi.fn()];
    finger.landed();
    finger.landed();
    finger.lifted();
    finger.lifted();
    whenStill(work);
    vi.advanceTimersByTime(1000);
    expect(work).toHaveBeenCalledTimes(1);
  });
});
