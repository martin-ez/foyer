import { describe, expect, it } from "vitest";
import { weekInSmall } from "../src/calendar/week-in-small";

describe("weekInSmall", () => {
  it("lays out the week of a day from Monday, with today, the days gone by and those of another month", () => {
    const week = weekInSmall("2026-12-02", "2026-12-02", () => 0);

    expect(week.map(({ date }) => date)).toEqual([
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
      "2026-12-06",
    ]);
    expect(week.filter(({ today }) => today).map(({ date }) => date)).toEqual(["2026-12-02"]);
    expect(week.filter(({ past }) => past).map(({ date }) => date)).toEqual([
      "2026-11-30",
      "2026-12-01",
    ]);
    expect(week.filter(({ faint }) => faint).map(({ date }) => date)).toEqual(["2026-11-30"]);
  });

  it("marks every day gone by on a week before today's, and none on a week after it", () => {
    const before = weekInSmall("2026-11-24", "2026-12-02", () => 0);
    const after = weekInSmall("2026-12-09", "2026-12-02", () => 0);

    expect(before.every(({ past, today }) => past && !today)).toBe(true);
    expect(after.some(({ past, today }) => past || today)).toBe(false);
  });

  it("counts the stickers on each day as it's told", () => {
    const counts: Record<string, number> = { "2026-12-01": 2, "2026-12-05": 1 };

    const week = weekInSmall("2026-12-02", "2026-12-02", (date) => counts[date] ?? 0);

    expect(week.map(({ stickers }) => stickers)).toEqual([0, 2, 0, 0, 0, 1, 0]);
  });
});
