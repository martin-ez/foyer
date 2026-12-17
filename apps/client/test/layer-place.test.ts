import { a4Portrait } from "@foyer/shared";
import { describe, expect, it } from "vitest";
import { layers, pile, sizes } from "../src/design/tokens";
import { grownFrom, layerPlace, putAwayInto, shrinkingBack } from "../src/shell/layer-place";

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

  it("lays a document where a page lies, and one on top of it a step right and down, as wide", () => {
    const page = layerPlace({ view, wide: true, page: a4Portrait, depth: 0 }).page;
    const first = layerPlace({ view, wide: true, page: a4Portrait, depth: 0, document: true });
    const second = layerPlace({ view, wide: true, page: a4Portrait, depth: 1, document: true });

    expect(first.page).toEqual(page);
    expect(second.page.left).toBeCloseTo(page.left + layers.documentStep.x);
    expect(second.page.top).toBeCloseTo(page.top + layers.documentStep.y);
    expect(second.page.width).toBeCloseTo(page.width);
    expect(second.page.top + second.page.height).toBeCloseTo(page.top + page.height);
    expect(second.close).toEqual({
      x: second.page.left + second.page.width + layers.close.beside,
      y: second.page.top,
    });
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

  it("lays a whole page over the whole view, however many layers lie under it", () => {
    for (const depth of [0, 2]) {
      const { page } = layerPlace({ view, wide: false, page: a4Portrait, depth, whole: true });

      expect(page).toEqual({ left: 0, top: 0, width: view.width, height: view.height });
    }
  });

  it("lays a document over the whole view, however many layers lie under it", () => {
    for (const depth of [0, 2]) {
      const { page } = layerPlace({ view, wide: false, page: a4Portrait, depth, document: true });

      expect(page).toEqual({ left: 0, top: 0, width: view.width, height: view.height });
    }
  });

  it("lays a whole page on a wide screen as any other", () => {
    const wide = { width: 1194, height: 834 };

    expect(layerPlace({ view: wide, wide: true, page: a4Portrait, depth: 0, whole: true })).toEqual(
      layerPlace({ view: wide, wide: true, page: a4Portrait, depth: 0 }),
    );
  });
});

describe("putAwayInto", () => {
  const view = { width: 390, height: 844 };

  it("puts a page away on a phone into the pile's front card, as much of it as shows", () => {
    const [front] = pile.slots;

    expect(putAwayInto(view, false, "notebook")).toEqual({
      left: front?.left,
      top: view.height - (front?.shows ?? 0),
      width: pile.card.width,
      height: front?.shows,
    });
  });

  it("puts a page away on a phone back into the capture button, in the bottom-right corner", () => {
    const corner = sizes.captureCorner.phone;
    const button = putAwayInto(view, false, "button");

    expect(button?.width).toBe(sizes.capture.phone);
    expect(button?.height).toBe(sizes.capture.phone);
    expect((button?.left ?? 0) + (button?.width ?? 0)).toBe(view.width - corner.right);
    expect((button?.top ?? 0) + (button?.height ?? 0)).toBe(view.height - corner.bottom);
  });

  it("puts a page away nowhere new on a wide screen, so it goes back where it came from", () => {
    expect(putAwayInto({ width: 1194, height: 834 }, true, "notebook")).toBeNull();
    expect(putAwayInto({ width: 1194, height: 834 }, true, "button")).toBeNull();
  });
});

describe("grownFrom", () => {
  const place = { left: 100, top: 50, width: 400, height: 600 };

  it("starts a layer on the box of the sticker that opened it, as wide as it and cut off at its foot", () => {
    const sticker = { left: 300, top: 500, width: 100, height: 30 };

    const start = grownFrom(place, sticker);

    expect(place.left + start.x).toBe(sticker.left);
    expect(place.top + start.y).toBe(sticker.top);
    expect(place.width * start.scale).toBe(sticker.width);
    expect(start.height * start.scale).toBeCloseTo(sticker.height);
  });

  it("never cuts a layer off below its own foot, from a box taller than its page", () => {
    const tall = { left: 300, top: 100, width: 40, height: 200 };

    const start = grownFrom(place, tall);

    expect(start.height).toBe(place.height);
  });

  it("starts a layer as its whole page in small, its middle on the point that opened it", () => {
    const start = grownFrom(place, { x: 40, y: 700 });

    expect(place.left + start.x + (place.width * start.scale) / 2).toBeCloseTo(40);
    expect(place.top + start.y + (place.height * start.scale) / 2).toBeCloseTo(700);
    expect(start.height).toBe(place.height);
    expect(start.scale).toBeGreaterThan(0);
    expect(start.scale).toBeLessThan(1);
  });

  it("starts a layer in small around its own middle without a point", () => {
    const start = grownFrom(place, null);

    expect(start.x + (place.width * start.scale) / 2).toBeCloseTo(place.width / 2);
    expect(start.y + (place.height * start.scale) / 2).toBeCloseTo(place.height / 2);
    expect(start.scale).toBeLessThan(1);
  });
});

describe("shrinkingBack", () => {
  it("goes straight from where the layer was pulled to what it grew out of", () => {
    const back = shrinkingBack({ x: 30, y: 400 }, 0, 0);

    expect(back.distance).toBeCloseTo(Math.hypot(30, 400));
  });

  it("starts at the finger's speed along that way, in its share of the way a second", () => {
    const below = shrinkingBack({ x: 0, y: 500 }, 100, 1);

    expect(below.distance).toBe(400);
    expect(below.speed * below.distance).toBeCloseTo(1000);
  });

  it("counts only the part of the finger's speed that goes its way", () => {
    const aside = shrinkingBack({ x: 300, y: 500 }, 100, 1);

    expect(aside.speed * aside.distance).toBeCloseTo(800);
  });

  it("starts from rest where what it grew out of lies above where it was let go", () => {
    expect(shrinkingBack({ x: 0, y: 50 }, 300, 2).speed).toBe(0);
  });

  it("doesn't move when it's let go on what it grew out of", () => {
    expect(shrinkingBack({ x: 0, y: 120 }, 120, 2)).toEqual({ distance: 0, speed: 0 });
  });
});
