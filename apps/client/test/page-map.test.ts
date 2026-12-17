import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => import("react-native-web"));
const { PageMap, pointOnMap, sharesOf } = await import("../src/page/page-map");

const page = { width: 600, height: 800 };

describe("the shares of a page a part of it covers", () => {
  it("measures the part from the page's top-left corner, as shares of its width and height", () => {
    expect(sharesOf({ x: 150, y: 200, width: 300, height: 400 }, page)).toEqual({
      left: 0.25,
      top: 0.25,
      width: 0.5,
      height: 0.5,
    });
  });

  it("keeps to the page's edges, where the desk shows past them", () => {
    expect(sharesOf({ x: -60, y: 600, width: 300, height: 400 }, page)).toEqual({
      left: 0,
      top: 0.75,
      width: 0.4,
      height: 0.25,
    });
  });

  it("covers the whole of a page with no size yet", () => {
    expect(sharesOf({ x: 10, y: 10, width: 10, height: 10 }, { width: 0, height: 0 })).toEqual({
      left: 0,
      top: 0,
      width: 1,
      height: 1,
    });
  });
});

describe("the point of a page under a point on its map", () => {
  const map = { width: 30, height: 40 };

  it("lies as far across and down the page as it lies on the map", () => {
    expect(pointOnMap({ x: 15, y: 10 }, map, page)).toEqual({ x: 300, y: 200 });
  });

  it("keeps to the page's edges when the finger goes past the map's", () => {
    expect(pointOnMap({ x: -5, y: 60 }, map, page)).toEqual({ x: 0, y: 800 });
  });
});

describe("a page's map", () => {
  const part = { x: 0, y: 0, width: 300, height: 400 };

  it("shows a page once it's larger than the screen, and no longer once it isn't", () => {
    const map = new PageMap();
    const told = vi.fn();
    map.subscribe(told);

    expect(map.mapped()).toBeNull();
    map.follow(part, page, true);
    expect(map.mapped()).toEqual({ page });
    expect(told).toHaveBeenCalledTimes(1);

    map.follow(part, page, false);
    expect(map.mapped()).toBeNull();
    expect(told).toHaveBeenCalledTimes(2);
  });

  it("follows what shows of the page without telling anyone, while it stays larger", () => {
    const map = new PageMap();
    const told = vi.fn();
    map.subscribe(told);
    map.follow(part, page, true);

    map.follow({ ...part, x: 150 }, page, true);
    map.follow({ ...part, x: 300, y: 400 }, page, true);

    expect(told).toHaveBeenCalledTimes(1);
    expect(map.shares()).toEqual({ left: 0.5, top: 0.5, width: 0.5, height: 0.5 });
  });

  it("stops telling a listener once it unsubscribes", () => {
    const map = new PageMap();
    const told = vi.fn();
    const unsubscribe = map.subscribe(told);

    unsubscribe();
    map.follow(part, page, true);

    expect(told).not.toHaveBeenCalled();
  });

  it("moves the page that lets it, until the page stops letting it", () => {
    const map = new PageMap();
    const moves = vi.fn();

    map.goTo({ x: 1, y: 1 });
    const stop = map.movesWith(moves);
    map.goTo({ x: 300, y: 200 });
    stop();
    map.goTo({ x: 2, y: 2 });

    expect(moves.mock.calls).toEqual([[{ x: 300, y: 200 }]]);
  });

  it("keeps moving the page that took over from one that stopped later", () => {
    const map = new PageMap();
    const first = vi.fn();
    const second = vi.fn();

    const stopFirst = map.movesWith(first);
    map.movesWith(second);
    stopFirst();
    map.goTo({ x: 10, y: 10 });

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith({ x: 10, y: 10 });
  });
});
