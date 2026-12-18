import { describe, expect, it } from "vitest";
import { shiftOntoScreen } from "../src/design/on-screen";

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

  it("never moves what already starts nearer the screen's left than the edge", () => {
    expect(shiftOntoScreen(10, 400, screen, edge)).toBe(0);
    expect(shiftOntoScreen(-20, 420, screen, edge)).toBe(0);
  });

  it("never moves anything right", () => {
    expect(shiftOntoScreen(-50, 220, screen, edge)).toBe(0);
  });
});
