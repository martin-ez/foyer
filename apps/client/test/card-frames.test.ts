import { describe, expect, it } from "vitest";
import { cards } from "../src/design/tokens";
import {
  cardWay,
  closesBy,
  coverOn,
  middleFrame,
  spread,
  titleLetsGoAfter,
  titlePull,
} from "../src/shell/card-frames";

describe("middleFrame", () => {
  it("lays a card as tall as asked in the middle of the window", () => {
    expect(middleFrame({ width: 400, height: 800 }, 200, 1.5)).toEqual({
      x: 100,
      y: 250,
      width: 200,
      height: 300,
    });
  });
});

describe("coverOn", () => {
  it("closes a tall paper into a cover as wide as it, in its middle", () => {
    expect(coverOn({ x: 10, y: 20, width: 200, height: 500 }, 1.5)).toEqual({
      x: 10,
      y: 120,
      width: 200,
      height: 300,
    });
  });

  it("closes a wide paper into a cover as tall as it, in its middle", () => {
    expect(coverOn({ x: 0, y: 0, width: 600, height: 300 }, 1.5)).toEqual({
      x: 200,
      y: 0,
      width: 200,
      height: 300,
    });
  });
});

describe("titleLetsGoAfter", () => {
  it("lets a phone's title go a quarter of the screen down", () => {
    expect(titleLetsGoAfter(800, false)).toBe(200);
  });

  it("lets a wide screen's title go the same distance down however tall the screen", () => {
    expect(titleLetsGoAfter(768, true)).toBe(cards.pullOnWide);
    expect(titleLetsGoAfter(1200, true)).toBe(cards.pullOnWide);
  });
});

describe("titlePull", () => {
  const pull = { goesOnAt: 0.25, flick: 0.5 };

  it("slides the list down until it meets the card in the middle", () => {
    const { distance } = titlePull(200, { x: 0, y: 300, width: 200, height: 300 }, pull);
    expect(distance).toBe(300);
  });

  it("lets go as far down as it's told, however far the list slides", () => {
    for (const y of [240, 300, 420]) {
      const { distance, letGoAt } = titlePull(200, { x: 0, y, width: 200, height: 300 }, pull);
      expect(distance * letGoAt.goesOnAt).toBeCloseTo(200);
      expect(letGoAt.flick).toBe(pull.flick);
    }
  });

  it("slides the list further than the card where the card lies high, so it lets go short of the end", () => {
    const { distance, letGoAt } = titlePull(200, { x: 0, y: 60, width: 200, height: 300 }, pull);
    expect(distance).toBeGreaterThan(200);
    expect(letGoAt.goesOnAt).toBeLessThan(1);
  });
});

describe("cardWay", () => {
  const tallness = 1.5;
  const inRow = { x: 100, y: 250, width: 200, height: 300 };

  it("rises out of the pile, turned as it lies there, into its place in the row", () => {
    const way = cardWay(
      { frame: { x: 20, y: 700, width: 100, height: 220 }, lies: "piled", turn: -4 },
      inRow,
      tallness,
    );

    expect(way.width).toBe(200);
    expect(way.at).toEqual([0, 1]);
    expect(way.scale).toEqual([0.5, 1]);
    expect(way.turn).toEqual([-4, 0]);
    expect(way.opacity).toEqual([1, 1]);
    expect(way.x).toEqual([20 + 50 - 100, 100]);
    expect(way.y).toEqual([700 + 75 - 150, 250]);
  });

  it("closes a paper lying open into its cover where it lies, showing it, then travels", () => {
    const way = cardWay(
      { frame: { x: 400, y: 0, width: 400, height: 900 }, lies: "open", turn: 0 },
      inRow,
      tallness,
    );

    expect(way.at).toEqual([0, closesBy, 1]);
    expect(way.opacity).toEqual([0, 1, 1]);
    expect(way.scale).toEqual([2, 2, 1]);
    expect(way.x).toEqual([500, 500, 100]);
    expect(way.y).toEqual([300, 300, 250]);
  });
});

describe("spread", () => {
  it("measures how far apart two touches are", () => {
    expect(
      spread([
        { pageX: 0, pageY: 0 },
        { pageX: 30, pageY: 40 },
      ]),
    ).toBe(50);
  });

  it("measures nothing with fewer than two touches", () => {
    expect(spread([{ pageX: 10, pageY: 10 }])).toBe(0);
  });
});
