import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { holdMoving, stillAfterMilliseconds, whenStill } from "../src/design/stillness";

const letGo: (() => void)[] = [];

function held() {
  const release = holdMoving();
  letGo.push(release);
  return release;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  for (const release of letGo.splice(0)) release();
  vi.runAllTimers();
  vi.useRealTimers();
});

describe("whenStill", () => {
  it("runs work once nothing has moved for a while", () => {
    const work = vi.fn();

    whenStill(work);
    vi.advanceTimersByTime(stillAfterMilliseconds - 1);
    expect(work).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(work).toHaveBeenCalledTimes(1);
  });

  it("waits while a move holds the page, and for a while after it lets go", () => {
    const work = vi.fn();
    const release = held();

    whenStill(work);
    vi.advanceTimersByTime(stillAfterMilliseconds * 10);
    expect(work).not.toHaveBeenCalled();

    release();
    vi.advanceTimersByTime(stillAfterMilliseconds - 1);
    expect(work).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(work).toHaveBeenCalledTimes(1);
  });

  it("waits again when a move starts before the page has been still long enough", () => {
    const work = vi.fn();

    whenStill(work);
    vi.advanceTimersByTime(stillAfterMilliseconds - 1);
    const release = held();
    vi.advanceTimersByTime(stillAfterMilliseconds);
    expect(work).not.toHaveBeenCalled();

    release();
    vi.advanceTimersByTime(stillAfterMilliseconds);
    expect(work).toHaveBeenCalledTimes(1);
  });

  it("waits for every move holding the page, however often one lets go", () => {
    const work = vi.fn();
    const first = held();
    held();

    whenStill(work);
    first();
    first();
    vi.advanceTimersByTime(stillAfterMilliseconds * 10);

    expect(work).not.toHaveBeenCalled();
  });

  it("drops work that's called off before the page is still", () => {
    const work = vi.fn();

    const drop = whenStill(work);
    drop();
    vi.advanceTimersByTime(stillAfterMilliseconds * 10);

    expect(work).not.toHaveBeenCalled();
  });
});
