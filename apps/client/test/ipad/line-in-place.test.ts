import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Design } from "../../src/design/design";
import { emptyParts, type PageParts } from "../../src/frame/parts";
import { keepInPlace, placeOfLine } from "../../src/writing/line-in-place";

vi.mock("expo", async () => (await import("./pretend-ipad")).expo);
vi.mock("react-native", async () => (await import("./pretend-ipad")).reactNative);

const rowTall = 40;
const pageTall = 400;
const design = { edges: { top: 0 }, sizes: { bar: 60 }, grow: (size: number) => size } as Design;

let parts: PageParts;
let rowsAbove: number;

beforeEach(() => {
  rowsAbove = 3;
  parts = emptyParts();
  parts.scroll = new PretendPage() as unknown as HTMLElement;
  const row = {
    getBoundingClientRect: () => boxAt(rowsAbove * rowTall - scrolled(), rowTall),
  } as unknown as HTMLElement;
  parts.rows.set("line", { id: "line", row, mark: null, name: null, opens: null });
});

class PretendPage {
  readonly clientHeight = pageTall;
  #scrolled = 0;

  get scrollHeight() {
    return Math.max((rowsAbove + 1) * rowTall, pageTall, parts.reach.get());
  }

  get scrollTop() {
    return this.#scrolled;
  }

  set scrollTop(to: number) {
    this.#scrolled = Math.max(0, Math.min(to, this.scrollHeight - pageTall));
  }

  getBoundingClientRect() {
    return boxAt(0, pageTall);
  }
}

const boxAt = (top: number, height: number) => ({ top, height, bottom: top + height });
const scrolled = () => parts.scroll?.scrollTop ?? 0;
const place = (under = 0) => placeOfLine(parts, "line", design, under);

async function changeAbove(rows: number): Promise<number> {
  const before = place();
  if (!before) throw new Error("The line isn't in sight.");
  rowsAbove = rows;
  const by = keepInPlace(parts, before);
  await Promise.resolve();
  return by;
}

describe("the place of a line", () => {
  it("is where it lies on the screen", () => {
    expect(place()?.top).toBe(120);
  });

  it.each([
    ["it's under the bar", 0, 0],
    ["it's past the foot of the page", 10, 0],
    ["something covers it at the foot of the page", 7, 120],
  ])("isn't known while %s", (_, rows, under) => {
    rowsAbove = rows;
    expect(place(under)).toBeNull();
  });

  it("isn't known for a line the page doesn't show", () => {
    expect(placeOfLine(parts, "gone", design, 0)).toBeNull();
  });
});

describe("a line kept in its place", () => {
  it.each([
    ["many lines come above it, with the page at its top", 63, 60 * rowTall],
    ["a few come above it on a page shorter than the screen", 5, 2 * rowTall],
    ["nothing changes above it", 3, 0],
  ])("doesn't move on the screen when %s", async (_, rows, by) => {
    expect(await changeAbove(rows)).toBe(by);
    expect(place()?.top).toBe(120);
    expect(scrolled()).toBe(by);
  });

  it("doesn't move when lines above it go from a page that's scrolled", async () => {
    await changeAbove(63);
    expect(await changeAbove(23)).toBe(-40 * rowTall);
    expect(place()?.top).toBe(120);
  });

  it("moves up only by what's left once the page is at its top", async () => {
    await changeAbove(5);
    expect(await changeAbove(2)).toBe(-2 * rowTall);
    expect(scrolled()).toBe(0);
    expect(place()?.top).toBe(80);
  });

  it("leaves the page where it is once the line itself is gone", () => {
    const before = place();
    parts.rows.delete("line");
    expect(before && keepInPlace(parts, before)).toBe(0);
    expect(scrolled()).toBe(0);
  });
});
