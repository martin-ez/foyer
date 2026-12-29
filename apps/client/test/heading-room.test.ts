import { describe, expect, it } from "vitest";
import { dayWide, headingTall, lanesTall, topOfLane } from "../src/calendar/heading-room";
import type { Design } from "../src/design/design";

const design = {
  grow: (points: number) => points,
  spacing: { close: 6, edge: 14 },
  text: { weekDay: { lineHeight: 28 }, inWeek: { lineHeight: 18 }, inDay: { lineHeight: 18 } },
} as unknown as Design;

const tall = (holds: Partial<Parameters<typeof headingTall>[1]> = {}) =>
  headingTall(design, { isAbove: false, lanes: 0, names: 0, hasToDo: false, ...holds });

describe("the room above the hours", () => {
  it("is as tall for a day with little above its hours as for one with nothing", () => {
    expect(tall({ names: 1 })).toBe(tall());
  });

  it("grows by a line with each thing a full day has there", () => {
    const full = { lanes: 2, names: 1 };
    const grown = tall(full);

    expect(tall({ ...full, names: 2 }) - grown).toBe(18);
    expect(tall({ ...full, hasToDo: true }) - grown).toBe(18);
    expect(tall({ ...full, isAbove: true }) - grown).toBe(18);
    expect(tall({ ...full, lanes: 3 }) - grown).toBeGreaterThan(18);
  });
});

describe("the bars of a week", () => {
  it("lie one under the other, and clear of names that are above the numbers", () => {
    const [first, second] = [0, 1].map((lane) => topOfLane(design, lane, false));

    expect((second ?? 0) - (first ?? 0)).toBe(lanesTall(design, 1));
    expect(topOfLane(design, 0, true)).toBeGreaterThan(first ?? 0);
  });
});

describe("days side by side", () => {
  it("share the width that the hours at the side leave", () => {
    expect(dayWide(design, 390, 3)).toBe(108);
  });
});
