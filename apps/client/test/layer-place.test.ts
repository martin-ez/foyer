import { a4Portrait } from "@foyer/shared";
import { describe, expect, it } from "vitest";
import { layers, sizes } from "../src/design/tokens";
import { grownFrom, layerPlace } from "../src/shell/layer-place";

const ratio = a4Portrait.width / a4Portrait.height;
const close = sizes.touchTarget;

describe("layerPlace on a wide screen", () => {
  const view = { width: 1194, height: 834 };

  it("lays the page as tall as the view allows, in its middle, with Close beside its top-right corner", () => {
    const { page, close: at } = layerPlace({ view, wide: true, page: a4Portrait, depth: 0 });

    expect(page.height).toBe(view.height - layers.edge * 2);
    expect(page.width).toBeCloseTo(page.height * ratio);
    expect(page.top).toBe(layers.edge);
    expect(page.left).toBeCloseTo((view.width - page.width) / 2);
    expect(at).toEqual({ x: page.left + page.width + layers.close.beside, y: page.top });
  });

  it("keeps the page and its Close inside a view too narrow for a page that tall", () => {
    const upright = { width: 834, height: 1194 };
    const { page, close: at } = layerPlace({
      view: upright,
      wide: true,
      page: a4Portrait,
      depth: 0,
    });

    expect(page.height).toBeLessThan(upright.height - layers.edge * 2);
    expect(at.x + close).toBeCloseTo(upright.width - layers.edge);
    expect(page.left).toBeCloseTo(layers.edge + close + layers.close.beside);
  });

  it("lays each layer on top of another a step right and down, its foot where the first's is", () => {
    const first = layerPlace({ view, wide: true, page: a4Portrait, depth: 0 }).page;
    const second = layerPlace({ view, wide: true, page: a4Portrait, depth: 1 }).page;

    expect(second.left).toBeCloseTo(first.left + layers.step.x);
    expect(second.top).toBeCloseTo(first.top + layers.step.y);
    expect(second.top + second.height).toBeCloseTo(first.top + first.height);
    expect(second.width / second.height).toBeCloseTo(ratio);
  });

  it("stops stepping three layers up, laying any higher where the third lies", () => {
    const third = layerPlace({ view, wide: true, page: a4Portrait, depth: 3 });
    const higher = layerPlace({ view, wide: true, page: a4Portrait, depth: 7 });

    expect(higher).toEqual(third);
  });
});

describe("layerPlace on a phone", () => {
  const view = { width: 390, height: 844 };

  it("lays the page at the view's foot, at its full width, with Close above its right corner", () => {
    const { page, close: at } = layerPlace({ view, wide: false, page: a4Portrait, depth: 0 });

    expect(page.left).toBe(0);
    expect(page.width).toBe(view.width);
    expect(page.height).toBeCloseTo(view.width / ratio);
    expect(page.top + page.height).toBe(view.height);
    expect(at.x + close).toBe(view.width - layers.close.above);
    expect(at.y + close).toBeCloseTo(page.top - layers.close.above);
  });

  it("makes the page shorter than its width would when that leaves room for Close above it", () => {
    const short = { width: 844, height: 390 };
    const { page, close: at } = layerPlace({
      view: short,
      wide: false,
      page: a4Portrait,
      depth: 0,
    });

    expect(page.width).toBe(short.width);
    expect(page.top + page.height).toBe(short.height);
    expect(at.y).toBe(layers.close.above);
  });

  it("lays each layer on top of another a step shorter, still at the foot and full width", () => {
    const first = layerPlace({ view, wide: false, page: a4Portrait, depth: 0 }).page;
    const second = layerPlace({ view, wide: false, page: a4Portrait, depth: 1 }).page;

    expect(second.height).toBeCloseTo(first.height - layers.step.y);
    expect(second.width).toBe(view.width);
    expect(second.top + second.height).toBe(view.height);
  });
});

describe("grownFrom", () => {
  const place = { left: 100, top: 50, width: 400, height: 600 };

  it("starts a layer small, its middle on the point that opened it", () => {
    const start = grownFrom(place, { x: 40, y: 700 });

    expect(start.x).toBe(40 - 300);
    expect(start.y).toBe(700 - 350);
    expect(start.scale).toBeGreaterThan(0);
    expect(start.scale).toBeLessThan(1);
  });

  it("starts a layer from its own middle without a point", () => {
    const start = grownFrom(place, null);

    expect(start.x).toBe(0);
    expect(start.y).toBe(0);
    expect(start.scale).toBeLessThan(1);
  });
});
