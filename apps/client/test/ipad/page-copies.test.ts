import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PageCopies } from "../../src/frame/page-copies";
import { emptyParts } from "../../src/frame/parts";
import { asElement, iPad, PretendView } from "./pretend-ipad";

vi.mock("expo", async () => (await import("./pretend-ipad")).expo);
vi.mock("react-native", async () => (await import("./pretend-ipad")).reactNative);

const [name, mark] = [new PretendView(), new PretendView()];
const row = new PretendView({}, [mark, name]);
const page = new PretendView({}, [row]);
const box = { top: 300, left: 20, width: 340, height: 40 };

const pageCopies = () =>
  new PageCopies(
    asElement(
      new PretendView(
        {},
        [1, 2, 3, 4].map(() => new PretendView()),
      ),
    ),
  );
const shownIn = (copy: HTMLElement) =>
  iPad.copies.get((copy as unknown as PretendView).__nativeTag);

beforeEach(() => {
  vi.useFakeTimers();
  iPad.copies.clear();
  PretendView.drawn.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("copies of what's on a page of the iPad", () => {
  it("show the page above and below a row, with a line where it was cut", async () => {
    const copies = pageCopies();
    const parts = { ...emptyParts(), page: asElement(page) };
    const above = copies.ofPage(parts, { from: 0, to: 300 }, "#ddd");
    const below = copies.ofPage(parts, { from: 340, to: 800 }, "#ddd");
    copies.show();
    await vi.runAllTimersAsync();

    const whole = { of: page.__nativeTag, left: 0, top: 0, without: [] };
    const line = { colour: "#ddd" };
    expect(shownIn(above)).toEqual({
      ...whole,
      from: 0,
      to: 300,
      line: { ...line, isFirst: false },
    });
    expect(shownIn(below)).toEqual({
      ...whole,
      from: 340,
      to: 800,
      line: { ...line, isFirst: true },
    });
  });

  it("show a row where it is without what glides, and its words by themselves", async () => {
    const copies = pageCopies();
    const middle = copies.ofRow(asElement(row), box, { from: 310, to: 340 }, [
      asElement(name),
      null,
      asElement(mark),
    ]);
    const words = copies.ofWords(asElement(name), box);
    copies.show();
    await vi.runAllTimersAsync();

    expect(shownIn(middle)).toMatchObject({
      of: row.__nativeTag,
      left: 20,
      top: 300,
      from: 310,
      to: 340,
      without: [name.__nativeTag, mark.__nativeTag],
    });
    expect(shownIn(words)).toMatchObject({ of: name.__nativeTag, left: 0, top: 0, to: 40 });
  });

  it("are gone once they're taken away", async () => {
    const copies = pageCopies();
    copies.ofWords(asElement(name), box);
    copies.show();
    await vi.runAllTimersAsync();
    expect(iPad.copies.size).toBe(1);

    copies.remove();
    await vi.runAllTimersAsync();
    expect(iPad.copies.size).toBe(0);
  });
});
