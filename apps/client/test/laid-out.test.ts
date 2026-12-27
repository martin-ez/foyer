import { afterEach, expect, it, vi } from "vitest";
import { widthLaidOut } from "../src/design/laid-out";

afterEach(() => vi.unstubAllGlobals());

const laidOut = (width: string) => {
  vi.stubGlobal("getComputedStyle", () => ({ width }));
  return widthLaidOut({} as HTMLElement);
};

it("says how wide an element is laid out to a part of a point", () => {
  expect(laidOut("98.7031px")).toBe(98.7031);
});

it("says that an element that isn't laid out has no width", () => {
  expect(laidOut("auto")).toBe(0);
});
