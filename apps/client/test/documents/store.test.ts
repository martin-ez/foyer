import { describe, expect, it, vi } from "vitest";
import { Store } from "../../src/documents/frame/store";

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
});
