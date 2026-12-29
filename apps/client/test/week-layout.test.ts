import { describe, expect, it } from "vitest";
import { acrossDay, dayAt, placeOfDay, shownDays } from "../src/calendar/week-layout";

describe("the days a week shows", () => {
  it("are from Monday to Sunday", () => {
    const week = shownDays("2026-12-24", null, false);

    expect([week.length, week[0], week.at(-1)]).toEqual([7, "2026-12-21", "2026-12-27"]);
    expect(shownDays("2026-12-27", null, false)).toEqual(week);
  });

  it("are three where there's little room, with the one asked for in the middle", () => {
    expect(shownDays("2026-12-24", null, true)).toEqual(["2026-12-23", "2026-12-24", "2026-12-25"]);
  });

  it("stay the same three for as long as they have the one asked for", () => {
    const three = ["2026-12-23", "2026-12-24", "2026-12-25"];

    expect(shownDays("2026-12-25", "2026-12-23", true)).toEqual(three);
    expect(shownDays("2026-12-26", "2026-12-23", true)[0]).toBe("2026-12-25");
    expect(shownDays("2026-12-22", "2026-12-23", true)[0]).toBe("2026-12-21");
  });
});

describe("where a day lies among all days", () => {
  it("is one further for each day, across months and years", () => {
    const [last, first] = ["2026-12-31", "2027-01-01"].map(placeOfDay);

    expect((first ?? 0) - (last ?? 0)).toBe(1);
  });

  it("finds the day again, also before the first it counts from", () => {
    for (const day of ["1999-12-31", "2000-01-01", "2028-02-29"]) {
      expect(dayAt(placeOfDay(day))).toBe(day);
    }
  });
});

describe("what's at the same hours of a day", () => {
  const block = (at: number, column: number, columns: number, minutes = 60) => ({
    at,
    minutes,
    column,
    columns,
  });

  it("lies side by side", () => {
    const { shown, more } = acrossDay([block(600, 0, 2), block(630, 1, 2)], false);

    expect(shown).toMatchObject([
      { left: 0, width: 0.5, overlaps: false, hasRoom: false },
      { left: 0.5, width: 0.5, overlaps: false, hasRoom: false },
    ]);
    expect(more).toEqual([]);
  });

  it("shows three things, and counts the rest from when the first of them starts", () => {
    const five = [0, 1, 2, 3, 4].map((column) => block(600 + column * 10, column, 5));

    const { shown, more } = acrossDay([...five, block(900, 0, 1)], false);

    expect(shown.map(({ width, hasRoom }) => [Math.round(width * 100), hasRoom])).toEqual([
      [33, true],
      [33, true],
      [33, true],
      [100, false],
    ]);
    expect(more).toEqual([{ at: 630, count: 2 }]);
  });

  it("shows two things of more than three in a tight week", () => {
    const four = [0, 1, 2, 3].map((column) => block(600, column, 4));

    const { shown, more } = acrossDay(four, true);

    expect(shown.map(({ width, hasRoom }) => [width, hasRoom])).toEqual([
      [0.5, true],
      [0.5, true],
    ]);
    expect(more).toEqual([{ at: 600, count: 2 }]);
  });

  it("overlaps in a tight week, for more of each name to show", () => {
    const { shown } = acrossDay([block(600, 0, 2), block(630, 1, 2)], true);

    expect(shown).toMatchObject([
      { left: 0, width: 1, overlaps: false },
      { left: 0.3, width: 0.7, overlaps: true },
    ]);
  });

  it("stays side by side in a tight week when it starts too close together", () => {
    const { shown } = acrossDay([block(600, 0, 2), block(615, 1, 2)], true);

    expect(shown).toMatchObject([
      { left: 0, width: 0.5, overlaps: false },
      { left: 0.5, width: 0.5, overlaps: false },
    ]);
  });
});
