import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { afterMoves, holdMoving, isMoving, whenStill } from "../../src/documents/design/stillness";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("isMoving", () => {
  it("says that something moves until the last move has stopped", () => {
    expect(isMoving()).toBe(false);
    const [one, other] = [holdMoving(), holdMoving()];
    one();
    one();
    expect(isMoving()).toBe(true);
    other();
    expect(isMoving()).toBe(false);
  });
});

describe("whenStill", () => {
  it("runs work once nothing has moved for a moment", () => {
    const work = vi.fn();
    const stop = holdMoving();
    whenStill(work);
    vi.advanceTimersByTime(5000);
    expect(work).not.toHaveBeenCalled();

    stop();
    vi.advanceTimersByTime(1000);
    expect(work).toHaveBeenCalledTimes(1);
  });

  it("waits again when something moves before the moment is over", () => {
    const work = vi.fn();
    whenStill(work);
    vi.advanceTimersByTime(100);
    const stop = holdMoving();
    vi.advanceTimersByTime(5000);
    expect(work).not.toHaveBeenCalled();
    stop();
    vi.advanceTimersByTime(1000);
    expect(work).toHaveBeenCalled();
  });

  it("drops work that isn't wanted any more", () => {
    const work = vi.fn();
    whenStill(work)();
    vi.advanceTimersByTime(5000);
    expect(work).not.toHaveBeenCalled();
  });
});

describe("afterMoves", () => {
  it("runs work at once when nothing moves", () => {
    const work = vi.fn();
    afterMoves(work);
    expect(work).toHaveBeenCalledTimes(1);
  });

  it("runs work right after everything stopped, unless it's dropped", async () => {
    const [work, dropped] = [vi.fn(), vi.fn()];
    const [one, other] = [holdMoving(), holdMoving()];
    afterMoves(work);
    afterMoves(dropped)();
    one();
    await vi.advanceTimersByTimeAsync(1000);
    expect(work).not.toHaveBeenCalled();
    other();
    await vi.advanceTimersByTimeAsync(0);
    expect(work).toHaveBeenCalledTimes(1);
    expect(dropped).not.toHaveBeenCalled();
  });
});
