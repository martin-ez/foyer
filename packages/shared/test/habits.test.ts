import { addDays, habitCount, habitDepths, mondayOf, quiltPieces } from "@foyer/shared";
import { describe, expect, it } from "vitest";

const today = "2026-12-24";

const ago = (...days: number[]) => days.map((day) => addDays(today, -day));
const daysFrom = (first: number, last: number) =>
  Array.from({ length: first - last + 1 }, (_, index) => first - index);

describe("how long a habit has been kept up", () => {
  it("is nothing for one never done", () => {
    expect(habitCount([], today)).toMatchObject({ days: 0, weeks: 0, number: 0 });
  });

  it("counts the days done in a row", () => {
    expect(habitCount(ago(4, 3, 2, 1, 0), today)).toMatchObject({ number: 5, unit: "days" });
  });

  it("counts a day once, in whatever order they come", () => {
    expect(habitCount(ago(0, 2, 1, 2), today).days).toBe(3);
  });

  it("lets one missed day go, without counting it", () => {
    expect(habitCount(ago(4, 3, 1, 0), today).days).toBe(4);
  });

  it("ends after two missed days", () => {
    expect(habitCount(ago(5, 4, 3, 0), today).days).toBe(1);
  });

  it("never counts today as missed", () => {
    expect(habitCount(ago(4, 3, 2), today).days).toBe(3);
    expect(habitCount(ago(5, 4, 3), today).days).toBe(0);
  });

  it("goes on once a forgotten day is filled in", () => {
    const done = ago(6, 5, 4, 1, 0);
    expect(habitCount(done, today).days).toBe(2);
    expect(habitCount([...done, ...ago(3)], today).days).toBe(6);
  });

  it("leaves out days after today, which a device ahead of this one may have ticked", () => {
    expect(habitCount(ago(1, 0, -1), today).days).toBe(2);
  });

  it("counts a week with one day done", () => {
    expect(habitCount(ago(21, 15, 9, 2), today)).toMatchObject({ number: 4, unit: "weeks" });
  });

  it("lets one missed week go, and ends after two", () => {
    expect(habitCount(ago(28, 21, 7), today).weeks).toBe(3);
    expect(habitCount(ago(35, 28, 7), today).weeks).toBe(1);
  });

  it("never counts this week as missed", () => {
    expect(habitCount(ago(21, 14), today).weeks).toBe(2);
    expect(habitCount(ago(28, 21), today).weeks).toBe(0);
  });

  it("shows whichever is higher, and weeks when they're the same", () => {
    expect(habitCount(ago(...daysFrom(9, 0)), today)).toMatchObject({ days: 10, unit: "days" });
    expect(habitCount(ago(7, 1, 0), today)).toMatchObject({ days: 2, weeks: 2, unit: "weeks" });
  });

  it("knows when it's the longest yet, once it was started over", () => {
    expect(habitCount(ago(2, 1, 0), today).isLongest).toBe(false);
    expect(habitCount(ago(9, 8, 2, 1, 0), today).isLongest).toBe(true);
    expect(habitCount(ago(9, 8, 7, 6, 2, 1, 0), today).isLongest).toBe(false);
  });

  it("reaches further at each mark, and all the way at the last", () => {
    const reachAfter = (days: number) => habitCount(ago(...daysFrom(days - 1, 0)), today).reach;
    expect(reachAfter(3)).toBeCloseTo(1 / 8);
    expect(reachAfter(5)).toBeCloseTo(1.5 / 8);
    expect(reachAfter(100)).toBeCloseTo(6 / 8);
    expect(reachAfter(365)).toBe(1);
    expect(reachAfter(400)).toBe(1);
  });

  it("knows the days and the weeks it reaches further at", () => {
    const further = (days: number[]) =>
      habitCount(
        days.flatMap((day) => ago(day)),
        today,
      );
    const daily = (days: number) => further(daysFrom(days - 1, 0));
    expect([1, 2, 3, 4, 7, 14].filter((days) => daily(days).reachesFurther)).toEqual([3, 7, 14]);
    const weekly = (weeks: number) => further(daysFrom(weeks - 1, 0).map((week) => week * 7));
    expect(weekly(7)).toMatchObject({ unit: "weeks", reachesFurther: false });
    expect(weekly(8)).toMatchObject({ unit: "weeks", reachesFurther: true });
    expect(weekly(3).reachesFurther).toBe(true);
  });
});

describe("how deep a habit's colour is", () => {
  it("deepens a step for each day in a row, up to 12", () => {
    const depths = [...habitDepths(ago(...daysFrom(13, 0)), today).values()];
    expect(depths[0]).toBeCloseTo(1 / 12);
    expect(depths[5]).toBeCloseTo(6 / 12);
    expect(depths.slice(-3)).toEqual([1, 1, 1]);
  });

  it("pales a little for each missed day, never below a first day's", () => {
    const depths = habitDepths(ago(20, 4, 3, 1), today);
    expect(depths.get(addDays(today, -4))).toBeCloseTo(1 / 12);
    expect(depths.get(addDays(today, -1))).toBeCloseTo(2.6 / 12);
  });

  it("is only of the days it was done", () => {
    expect([...habitDepths(ago(1, 3), today).keys()]).toEqual(ago(3, 1));
  });
});

describe("a day's square in the quilt", () => {
  const monday = mondayOf(today);
  const areaOf = (corners: readonly (readonly [number, number])[]) =>
    Math.abs(
      corners.reduce((sum, [x, y], index) => {
        const [nextX, nextY] = corners[(index + 1) % corners.length] ?? [0, 0];
        return sum + x * nextY - nextX * y;
      }, 0) / 2,
    );

  it("is bare on a day with nothing", () => {
    expect(quiltPieces(today, 0)).toEqual([]);
  });

  it.each([1, 2, 3, 4])("is filled by %i habits", (habits) => {
    for (const day of [today, addDays(today, 1), addDays(today, 7)]) {
      const pieces = quiltPieces(day, habits);
      expect(pieces.map(({ habit }) => habit)).toEqual(Array.from({ length: habits }, (_, n) => n));
      const whole = pieces.reduce((sum, { corners }) => sum + areaOf(corners), 0);
      expect(whole).toBeCloseTo(1);
    }
  });

  it.each([5, 6, 7, 8])("has a diamond on top for %i habits", (habits) => {
    const pieces = quiltPieces(today, habits);
    expect(pieces.map(({ habit }) => habit)).toEqual(Array.from({ length: habits }, (_, n) => n));
    const onTop = pieces.filter(({ isOnTop }) => isOnTop);
    expect(onTop).toEqual(pieces.slice(4));
    const diamond = onTop.reduce((sum, { corners }) => sum + areaOf(corners), 0);
    expect(diamond).toBeCloseTo(0.64 ** 2 / 2);
  });

  it("has no more pieces than eight", () => {
    expect(quiltPieces(today, 11)).toEqual(quiltPieces(today, 8));
  });

  it("is mirrored in every other square", () => {
    const next = [quiltPieces(monday, 2), quiltPieces(addDays(monday, 7), 2)];
    expect(next[0]).not.toEqual(next[1]);
    expect(quiltPieces(addDays(monday, 14), 2)).toEqual(next[0]);
    expect(quiltPieces(addDays(monday, 1), 2)).not.toEqual(next[0]);
  });
});

describe("the Monday of a week", () => {
  it("is the day itself on a Monday, and up to six days before", () => {
    expect(mondayOf("2026-12-21")).toBe("2026-12-21");
    expect(mondayOf("2026-12-27")).toBe("2026-12-21");
    expect(mondayOf("2027-01-01")).toBe("2026-12-28");
  });
});
