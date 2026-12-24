import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { followRow } from "../../../src/documents/frame/follow-row";

type View = { parentElement: View | null };

const following = new Map<unknown, () => void>();

class SizesOnAnIpad {
  constructor(readonly changed: () => void) {}
  observe(view: unknown) {
    following.set(view, this.changed);
  }
  disconnect() {
    following.clear();
  }
}

const page: View = { parentElement: null };
const words: View = { parentElement: page };
const list: View = { parentElement: words };
const milk: View = { parentElement: list };

function follow(row: () => View, moved: () => void): () => void {
  return followRow({ page, words, row } as never, moved);
}

beforeEach(() => {
  following.clear();
  vi.stubGlobal("ResizeObserver", SizesOnAnIpad);
});

afterEach(() => vi.unstubAllGlobals());

describe("a row that's followed on the iPad", () => {
  it("has moved when it or anything it's in was laid out again", () => {
    const moved = vi.fn();
    follow(() => milk, moved);

    for (const view of [milk, list, words, page]) following.get(view)?.();

    expect(moved).toHaveBeenCalledTimes(4);
  });

  it("is followed on where it is once another view draws it", () => {
    const moved = vi.fn();
    const otherList: View = { parentElement: words };
    const redrawn: View = { parentElement: otherList };
    let row = milk;
    follow(() => row, moved);

    row = redrawn;
    following.get(words)?.();
    following.get(otherList)?.();
    following.get(redrawn)?.();

    expect(moved).toHaveBeenCalledTimes(3);
  });

  it("isn't followed any longer once it's let go of", () => {
    follow(() => milk, vi.fn())();
    expect(following.size).toBe(0);
  });
});
