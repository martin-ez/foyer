import { describe, expect, it } from "vitest";
import {
  goesOnIntoTheCard,
  middleFrame,
  pulledShare,
  shrunkInto,
  spread,
} from "../src/shell/card-frames";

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

describe("pulledShare", () => {
  it("takes a view all the way into its card over half the frame's height", () => {
    expect(pulledShare(0, 800)).toBe(0);
    expect(pulledShare(200, 800)).toBe(0.5);
    expect(pulledShare(400, 800)).toBe(1);
  });

  it("stays between nothing and all of the way", () => {
    expect(pulledShare(-50, 800)).toBe(0);
    expect(pulledShare(900, 800)).toBe(1);
    expect(pulledShare(100, 0)).toBe(0);
  });
});

describe("goesOnIntoTheCard", () => {
  it("goes on once pulled far enough, and springs back before", () => {
    expect(goesOnIntoTheCard(0.4, 0)).toBe(true);
    expect(goesOnIntoTheCard(0.2, 0)).toBe(false);
  });

  it("follows a flick, whichever way it goes", () => {
    expect(goesOnIntoTheCard(0.1, 1)).toBe(true);
    expect(goesOnIntoTheCard(0.9, -1)).toBe(false);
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
