import { describe, expect, it } from "vitest";
import { scrollToShow } from "../../../src/documents/ipad/nearest";

const shown = { top: 100, bottom: 500 };

describe("scrolling to show something", () => {
  it("doesn't scroll to what's already all in sight", () => {
    expect(scrollToShow({ top: 100, bottom: 144 }, shown)).toBe(0);
    expect(scrollToShow({ top: 456, bottom: 500 }, shown)).toBe(0);
  });

  it("scrolls up to what's over the edge at the top", () => {
    expect(scrollToShow({ top: 80, bottom: 124 }, shown)).toBe(-20);
  });

  it("scrolls down until the foot of what's below is in sight", () => {
    expect(scrollToShow({ top: 490, bottom: 534 }, shown)).toBe(34);
  });

  it("shows the top of what's taller than the room there is", () => {
    expect(scrollToShow({ top: 150, bottom: 900 }, shown)).toBe(50);
  });
});
