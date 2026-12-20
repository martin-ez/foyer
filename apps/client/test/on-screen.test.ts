import { describe, expect, it } from "vitest";
import { besideLine, shiftOntoScreen } from "../src/design/on-screen";

const screen = 390;
const edge = 16;

describe("shiftOntoScreen", () => {
  it("leaves where it is what ends inside the screen's edge", () => {
    expect(shiftOntoScreen(40, 300, screen, edge)).toBe(0);
    expect(shiftOntoScreen(74, 300, screen, edge)).toBe(0);
  });

  it("moves left as far as its right end needs to come inside the edge", () => {
    expect(shiftOntoScreen(100, 300, screen, edge)).toBe(-26);
    expect(shiftOntoScreen(500, 220, screen, edge)).toBe(-346);
  });

  it("stops at the edge on the screen's left when it's wider than the screen allows", () => {
    expect(shiftOntoScreen(60, 380, screen, edge)).toBe(-44);
  });

  it("moves right until it starts at the edge what starts nearer the screen's left", () => {
    expect(shiftOntoScreen(-10, 220, screen, edge)).toBe(26);
    expect(shiftOntoScreen(2, 220, screen, edge)).toBe(14);
  });

  it("starts at the edge on the screen's left what's wider than the screen allows", () => {
    expect(shiftOntoScreen(10, 400, screen, edge)).toBe(6);
    expect(shiftOntoScreen(-20, 420, screen, edge)).toBe(36);
    expect(shiftOntoScreen(16, 420, screen, edge)).toBe(0);
  });
});

describe("besideLine", () => {
  const screen = { gap: 4, top: 16, bottom: 800 - 16, line: 30, height: 200 };

  it("opens under a line while it ends inside the screen's foot", () => {
    expect(besideLine({ ...screen, foot: 300 })).toEqual({ side: "below", shift: 0 });
    expect(besideLine({ ...screen, foot: 580 })).toEqual({ side: "below", shift: 0 });
  });

  it("opens over a line it would otherwise run off the screen's foot under", () => {
    expect(besideLine({ ...screen, foot: 581 })).toEqual({ side: "above", shift: 0 });
    expect(besideLine({ ...screen, foot: 760 })).toEqual({ side: "above", shift: 0 });
  });

  it("stays over a line while it fits there, though it would fit under it now", () => {
    expect(besideLine({ ...screen, foot: 400, was: "above" })).toEqual({ side: "above", shift: 0 });
  });

  it("goes back under a line once it no longer fits over it", () => {
    expect(besideLine({ ...screen, foot: 200, was: "above" })).toEqual({ side: "below", shift: 0 });
  });

  it("opens on the side with more room when it fits on neither, moved onto the screen", () => {
    const tall = { ...screen, height: 500 };
    expect(besideLine({ ...tall, foot: 300 })).toEqual({ side: "below", shift: -20 });
    expect(besideLine({ ...tall, foot: 540 })).toEqual({ side: "above", shift: 10 });
  });

  it("keeps its top on the screen when it's taller than the screen", () => {
    expect(besideLine({ ...screen, height: 900, foot: 300 })).toEqual({
      side: "below",
      shift: 16 - 304,
    });
  });
});
