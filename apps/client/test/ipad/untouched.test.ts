import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { holdMoving } from "../../src/design/stillness";
import { whenUntouched } from "../../src/design/untouched";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

it("runs work on the iPad, which has no window to hear fingers on, once nothing moves", () => {
  const work = vi.fn();
  const stop = holdMoving();
  whenUntouched(work);
  vi.advanceTimersByTime(5000);
  expect(work).not.toHaveBeenCalled();

  stop();
  vi.advanceTimersByTime(1000);
  expect(work).toHaveBeenCalledTimes(1);
});
