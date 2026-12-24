import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { holdMoving } from "../../src/documents/design/stillness";
import { Store } from "../../src/documents/frame/store";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("Store", () => {
  it("tells those who follow it of each change, until they stop", () => {
    const store = new Store(1);
    const seen: number[] = [];
    const stop = store.follow(() => seen.push(store.get()));
    store.set(2);
    store.set(3);
    stop();
    store.set(4);
    expect(seen).toEqual([2, 3]);
    expect(store.get()).toBe(4);
  });

  it("tells nobody when nothing changed", () => {
    const store = new Store("same");
    const changed = vi.fn();
    store.follow(changed);
    store.set("same");
    expect(changed).not.toHaveBeenCalled();
  });

  it("tells those who can wait of several changes at once, after what moves has stopped", () => {
    const store = new Store(1);
    const seen: number[] = [];
    store.followOnceStill(() => seen.push(store.get()));
    const stopMoving = holdMoving();
    store.set(2);
    store.set(3);
    vi.advanceTimersByTime(5000);
    expect(seen).toEqual([]);

    stopMoving();
    vi.advanceTimersByTime(1000);
    expect(seen).toEqual([3]);
  });

  it("tells those in sight of each change, and the others as soon as they come into sight", () => {
    const store = new Store(1);
    const inSight = new Store(true);
    const seen: number[] = [];
    store.followOnceStill(() => seen.push(store.get()), inSight);
    const stopMoving = holdMoving();
    store.set(2);
    expect(seen).toEqual([2]);

    inSight.set(false);
    store.set(3);
    store.set(4);
    expect(seen).toEqual([2]);
    inSight.set(true);
    expect(seen).toEqual([2, 4]);

    stopMoving();
    inSight.set(false);
    inSight.set(true);
    vi.advanceTimersByTime(5000);
    expect(seen).toEqual([2, 4]);
  });

  it("tells those out of sight of a change too, once nothing has moved for a moment", () => {
    const store = new Store(1);
    const seen: number[] = [];
    const stop = store.followOnceStill(() => seen.push(store.get()), new Store(false));
    store.set(2);
    expect(seen).toEqual([]);
    vi.advanceTimersByTime(1000);
    expect(seen).toEqual([2]);

    store.set(3);
    stop();
    vi.advanceTimersByTime(1000);
    expect(seen).toEqual([2]);
  });

  it("tells nothing of a change to those who stop following before it's still", () => {
    const store = new Store(1);
    const changed = vi.fn();
    const stop = store.followOnceStill(changed);
    store.set(2);
    stop();
    vi.advanceTimersByTime(5000);
    expect(changed).not.toHaveBeenCalled();
  });
});
