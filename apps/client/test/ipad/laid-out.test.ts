import { expect, it } from "vitest";
import { widthLaidOut } from "../../src/design/laid-out";

const drawnAt = (width: number, scale = 1) =>
  ({
    offsetWidth: Math.round(width),
    getBoundingClientRect: () => ({ width: width * scale }),
  }) as unknown as HTMLElement;

it("says how wide an element is laid out to a part of a point", () => {
  expect(widthLaidOut(drawnAt(98.6))).toBe(98.6);
});

it("says it in whole points while a move draws the element at another size", () => {
  expect(widthLaidOut(drawnAt(98.6, 0.5))).toBe(99);
  expect(widthLaidOut(drawnAt(98.6, 1.2))).toBe(99);
});
