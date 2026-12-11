import { describe, expect, it } from "vitest";
import { middleFrame, pullIntoTheCard, shrunkInto, spread } from "../src/shell/card-frames";

describe("shrunkInto", () => {
  it("moves a view to its card's corner, scaled to the card's width and cut at its height", () => {
    const shrunk = shrunkInto(
      { width: 1000, height: 800 },
      { x: 40, y: 60, width: 250, height: 350 },
    );

    expect(shrunk).toEqual({ x: 40, y: 60, scale: 0.25, height: 1400 });
  });

  it("leaves a view that hasn't been measured yet at its own size", () => {
    expect(shrunkInto({ width: 0, height: 0 }, { x: 0, y: 0, width: 250, height: 350 })).toEqual({
      x: 0,
      y: 0,
      scale: 1,
      height: 350,
    });
  });
});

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

describe("pullIntoTheCard", () => {
  const shrunk = { y: 300, scale: 0.5 };

  it("keeps the point the finger holds under it, all the way into the card", () => {
    const pull = pullIntoTheCard(shrunk, 100, 0);
    expect(pull).toBe(250);
    const at = (share: number) => shrunk.y * share + 100 * (1 + (shrunk.scale - 1) * share);
    expect(at(1) - at(0)).toBe(pull);
  });

  it("goes on from where a view caught on its way lies, under the finger", () => {
    const share = 0.5;
    const fingerY = shrunk.y * share + 100 * (1 + (shrunk.scale - 1) * share);
    expect(pullIntoTheCard(shrunk, fingerY, share)).toBe(250);
  });

  it("pulls at least 48 points where the card lies barely below the finger", () => {
    expect(pullIntoTheCard({ y: 40, scale: 0.5 }, 60, 0)).toBe(48);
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
