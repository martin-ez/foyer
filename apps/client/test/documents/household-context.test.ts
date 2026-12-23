import { expect, it } from "vitest";
import { isSame } from "../../src/documents/household/household-context";

it("says two values hold the same when every part of them does", () => {
  const bars = () => ({ names: ["Swimming"], at: { day: "2026-12-22", lanes: [0, 1] } });

  expect(isSame(bars(), bars())).toBe(true);
  expect(isSame(bars(), { ...bars(), names: ["Swimming", "Dentist"] })).toBe(false);
  expect(isSame(bars(), { ...bars(), at: { day: "2026-12-23", lanes: [0, 1] } })).toBe(false);
});

it("tells a missing part from one that's undefined, and a list from an object", () => {
  expect(isSame({ note: undefined }, { name: undefined })).toBe(false);
  expect(isSame([], {})).toBe(false);
});

it("takes what isn't a plain object as the same only when it's the same one", () => {
  const day = new Date(0);

  expect(isSame(day, day)).toBe(true);
  expect(isSame(day, new Date(0))).toBe(false);
});
