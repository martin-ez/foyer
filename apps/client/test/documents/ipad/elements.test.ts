import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { scrollerAround } from "../../../src/documents/frame/scroller";
import { completeElements } from "../../../src/documents/ipad/elements";
import { asElement, PretendView } from "./pretend-ipad";

vi.mock("expo", async () => (await import("./pretend-ipad")).expo);
vi.mock("react-native", async () => (await import("./pretend-ipad")).reactNative);

class Drawn extends PretendView {
  static readonly shown = new WeakMap<Drawn, number>();
  get scrollTop() {
    return Drawn.shown.get(this) ?? 0;
  }
}

class View extends Drawn {
  height = 0;
  override getBoundingClientRect() {
    return { top: this.top, bottom: this.top + this.height };
  }
}

class Page extends View {
  scrollHeight = 1000;
  clientHeight = 400;
  animated: boolean | null = null;
  scrollTo({ y, animated }: { y: number; animated: boolean }) {
    this.animated = animated;
    setTimeout(() => Drawn.shown.set(this, y), 20);
  }
}

beforeAll(() => {
  vi.stubGlobal("Element", Drawn);
  vi.stubGlobal("HTMLElement", View);
  completeElements();
});
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("what scrolls on the iPad", () => {
  it("says at once that it's where it was scrolled to, and no further than its end", () => {
    const page = asElement(new Page());
    page.scrollTop = 120;
    expect(page.scrollTop).toBe(120);
    page.scrollTop += 6;
    expect(page.scrollTop).toBe(126);
    page.scrollTop = 5000;
    expect(page.scrollTop).toBe(600);
    page.scrollTop = -20;
    expect(page.scrollTop).toBe(0);
  });

  it("is where the iPad says once a finger may have scrolled it", () => {
    const page = new Page();
    asElement(page).scrollTop = 120;
    vi.advanceTimersByTime(200);
    Drawn.shown.set(page, 300);
    expect(asElement(page).scrollTop).toBe(300);
  });

  it("scrolls on from where it is, smoothly when asked", () => {
    const page = new Page();
    Drawn.shown.set(page, 100);
    asElement(page).scrollBy({ top: 50, behavior: "smooth" });
    vi.advanceTimersByTime(200);
    expect(asElement(page).scrollTop).toBe(150);
    expect(page.animated).toBe(true);
  });

  it.each([
    ["stays for a row that's all in sight", { top: 150, height: 44 }, 200],
    ["goes up to the top of a row above", { top: 70, height: 44 }, 170],
    ["goes down to the foot of a row below", { top: 490, height: 44 }, 234],
    ["goes to the top of a row that's taller than it", { top: 150, height: 900 }, 250],
  ])("%s when asked to show one", (_, lies, scrolledTo) => {
    const row = Object.assign(new View(), lies);
    const page = Object.assign(new Page({}, [new View({}, [row])]), { top: 100, height: 400 });
    Drawn.shown.set(page, 200);
    asElement(row).scrollIntoView();
    expect(asElement(page).scrollTop).toBe(scrolledTo);
  });

  it("is the nearest view around something that does, or else all of it", () => {
    const row = new View();
    const list = new View({}, [row]);
    const page = new Page({}, [list]);
    new View({}, [page]);
    expect(scrollerAround(asElement(row))).toBe(page);

    const heading = new View();
    const whole = new View({}, [new View({}, [heading])]);
    expect(scrollerAround(asElement(heading))).toBe(whole);
  });
});

describe("a view of the iPad", () => {
  const words = new View();
  const row = new View({ dataSet: { itemId: "milk" } }, [words]);
  const list = new View({ role: "list" }, [row]);
  new View({ dataSet: { itemId: "garden" } }, [list]);

  it("says what its data and its props are", () => {
    expect(asElement(row).getAttribute("data-item-id")).toBe("milk");
    expect(asElement(list).getAttribute("role")).toBe("list");
    expect(asElement(row).getAttribute("role")).toBeNull();
  });

  it("finds the nearest one around it by its data or its role", () => {
    expect(asElement(words).closest("[data-item-id]")).toBe(row);
    expect(asElement(row).closest("[data-item-id]")).toBe(row);
    expect(asElement(words).closest("[role=list]")).toBe(list);
    expect(asElement(words).closest("[role=menu], [role=list]")).toBe(list);
    expect(asElement(words).closest("[role=menu]")).toBeNull();
  });
});
