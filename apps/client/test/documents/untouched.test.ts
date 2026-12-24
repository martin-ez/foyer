import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { holdMoving } from "../../src/documents/design/stillness";
import { whenUntouched } from "../../src/documents/design/untouched";

const page = new EventTarget();

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", page);
});
afterEach(() => {
  finger("pointercancel");
  finger("pointercancel", 2);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("whenUntouched", () => {
  it("runs work once nothing has moved for a moment", () => {
    const work = vi.fn();
    const stop = holdMoving();
    whenUntouched(work);
    vi.advanceTimersByTime(5000);
    expect(work).not.toHaveBeenCalled();
    stop();
    vi.advanceTimersByTime(1000);
    expect(work).toHaveBeenCalledTimes(1);
  });

  it.each(["pointerup", "pointercancel"])("waits for a finger until its %s", (end) => {
    const work = vi.fn();
    whenUntouched(work);
    finger("pointerdown");
    vi.advanceTimersByTime(5000);
    expect(work).not.toHaveBeenCalled();
    finger(end);
    expect(work).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(work).toHaveBeenCalledTimes(1);
  });

  it("waits until the last of several fingers is lifted", () => {
    const work = vi.fn();
    whenUntouched(work);
    finger("pointerdown");
    finger("pointerdown", 2);
    vi.advanceTimersByTime(1000);
    finger("pointerup");
    vi.advanceTimersByTime(1000);
    expect(work).not.toHaveBeenCalled();
    finger("pointerup", 2);
    vi.advanceTimersByTime(1000);
    expect(work).toHaveBeenCalledTimes(1);
  });

  it("forgets a finger the device never said was lifted once another touches the page", () => {
    const work = vi.fn();
    whenUntouched(work);
    finger("pointerdown", 2, true);
    vi.advanceTimersByTime(1000);
    finger("pointerdown");
    finger("pointerup");
    vi.advanceTimersByTime(1000);
    expect(work).toHaveBeenCalledTimes(1);
  });

  it("drops work that isn't wanted any more, before and during a touch", () => {
    const work = vi.fn();
    whenUntouched(work)();
    const drop = whenUntouched(work);
    finger("pointerdown");
    vi.advanceTimersByTime(1000);
    drop();
    finger("pointerup");
    vi.advanceTimersByTime(1000);
    expect(work).not.toHaveBeenCalled();
  });
});

function finger(does: string, pointerId = 1, isPrimary = pointerId === 1): void {
  page.dispatchEvent(Object.assign(new Event(does), { pointerId, isPrimary }));
}
